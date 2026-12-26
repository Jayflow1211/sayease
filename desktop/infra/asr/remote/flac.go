package remote

import (
	"bytes"
	"crypto/md5"
	"encoding/binary"
	"math"
)

const (
	flacSampleRate    = 16000
	flacBlockSize     = 4096
	flacMaxRiceParam  = 14
)

// encodeFLAC16k encodes 16kHz mono float32 PCM ([-1, 1]) into a spec-compliant,
// bit-exact 16-bit lossless FLAC stream (RFC 9639) using pure Go with zero
// external dependencies. On typical speech it cuts upload size ~2x vs PCM WAV.
func encodeFLAC16k(pcm []float32) []byte {
	samples := make([]int16, len(pcm))
	md5h := md5.New()
	raw := make([]byte, len(pcm)*2)
	for i, s := range pcm {
		if s > 1 {
			s = 1
		} else if s < -1 {
			s = -1
		}
		v := int16(s * 32767)
		samples[i] = v
		binary.LittleEndian.PutUint16(raw[i*2:], uint16(v))
	}
	md5h.Write(raw)
	sum := md5h.Sum(nil)

	minBlock := flacBlockSize
	if len(samples) > 0 && len(samples) < minBlock {
		minBlock = len(samples)
	}

	var out bytes.Buffer
	out.Grow(42 + len(samples))
	// Stream marker + last metadata block header (STREAMINFO, 34 bytes).
	out.WriteString("fLaC")
	out.WriteByte(0x80) // isLast=1, type=0 (STREAMINFO)
	out.WriteByte(0x00)
	out.WriteByte(0x00)
	out.WriteByte(34)

	var si [34]byte
	binary.BigEndian.PutUint16(si[0:2], uint16(minBlock))
	binary.BigEndian.PutUint16(si[2:4], uint16(flacBlockSize))
	// bytes 4..9: min/max frame size = 0 (unknown)
	// bytes 10..17: 20-bit sampleRate | 3-bit (ch-1) | 5-bit (bps-1) | 36-bit totalSamples
	total := uint64(len(samples))
	packed := (uint64(flacSampleRate) << 44) |
		(uint64(0) << 41) | // mono: 1-1
		(uint64(15) << 36) | // 16-bit: 16-1
		(total & ((1 << 36) - 1))
	binary.BigEndian.PutUint64(si[10:18], packed)
	copy(si[18:34], sum)
	out.Write(si[:])

	var bw bitWriter
	for frameNum, pos := uint64(0), 0; pos < len(samples); frameNum++ {
		end := pos + flacBlockSize
		if end > len(samples) {
			end = len(samples)
		}
		block := samples[pos:end]
		frameStart := out.Len()
		writeFLACFrame(&out, &bw, block, frameNum)
		crc := flacCRC16(out.Bytes()[frameStart:])
		out.WriteByte(byte(crc >> 8))
		out.WriteByte(byte(crc))
		pos = end
	}
	return out.Bytes()
}

func writeFLACFrame(out *bytes.Buffer, bw *bitWriter, block []int16, frameNum uint64) {
	n := len(block)
	var hdr [16]byte
	hn := 0
	hdr[hn] = 0xFF
	hn++
	hdr[hn] = 0xF8 // sync + reserved + fixed blocksize strategy
	hn++

	// Block size code (upper 4 bits) | sample rate code 0x0 (from STREAMINFO).
	var bsCode byte
	switch {
	case n == flacBlockSize:
		bsCode = 0x0C // 4096
	case n <= 256:
		bsCode = 0x06 // 8-bit (n-1)
	default:
		bsCode = 0x07 // 16-bit (n-1)
	}
	hdr[hn] = bsCode << 4
	hn++
	// Channel assignment 0x0 (mono) | sample size 0x4 (16-bit) | reserved 0.
	hdr[hn] = 0x08
	hn++
	hn += encodeFLACUTF8(hdr[hn:], frameNum)
	if bsCode == 0x06 {
		hdr[hn] = byte(n - 1)
		hn++
	} else if bsCode == 0x07 {
		binary.BigEndian.PutUint16(hdr[hn:hn+2], uint16(n-1))
		hn += 2
	}
	hdr[hn] = flacCRC8(hdr[:hn])
	hn++
	out.Write(hdr[:hn])

	bw.reset(out)

	// Fast path: constant block (all samples identical).
	allEq := true
	first := block[0]
	for i := 1; i < n; i++ {
		if block[i] != first {
			allEq = false
			break
		}
	}
	if allEq {
		bw.writeBits(0x00, 8) // subframe type CONSTANT
		bw.writeBits(uint64(uint16(first)), 16)
		bw.flushZero()
		return
	}

	// Pick best fixed predictor order (0..4) by total residual bit cost.
	bestOrder := -1
	bestRice := 0
	bestBits := n * 16 // verbatim fallback ceiling
	var bestRes []int32
	if n > 4 {
		resBuf := make([]int32, n)
		for order := 0; order <= 4; order++ {
			count := n - order
			for i := 0; i < count; i++ {
				resBuf[i] = fixedResidual(block, i+order, order)
			}
			k, bits := chooseRiceParam(resBuf[:count])
			totalBits := order*16 + 2 + 4 + 4 + bits
			if totalBits < bestBits {
				bestBits = totalBits
				bestOrder = order
				bestRice = k
				if len(bestRes) < count {
					bestRes = make([]int32, count)
				}
				copy(bestRes[:count], resBuf[:count])
			}
		}
	}

	if bestOrder < 0 {
		// Verbatim subframe fallback.
		bw.writeBits(0x02, 8) // type=VERBATIM (1 << 1)
		for _, s := range block {
			bw.writeBits(uint64(uint16(s)), 16)
		}
		bw.flushZero()
		return
	}

	// FIXED predictor subframe: type = (0x08 | order) << 1.
	bw.writeBits(uint64((0x08|bestOrder)<<1), 8)
	for i := 0; i < bestOrder; i++ {
		bw.writeBits(uint64(uint16(block[i])), 16)
	}
	// Residual header: coding method 00 (4-bit Rice), partition order 0000, Rice param k.
	bw.writeBits(0, 2)
	bw.writeBits(0, 4)
	bw.writeBits(uint64(bestRice), 4)
	count := n - bestOrder
	mask := uint32((1 << bestRice) - 1)
	for i := 0; i < count; i++ {
		u := zigzag32(bestRes[i])
		q := u >> uint(bestRice)
		bw.writeZeros(int(q))
		bw.writeBits(1, 1)
		if bestRice > 0 {
			bw.writeBits(uint64(u&mask), bestRice)
		}
	}
	bw.flushZero()
}

func fixedResidual(block []int16, i, order int) int32 {
	x := int32(block[i])
	switch order {
	case 0:
		return x
	case 1:
		return x - int32(block[i-1])
	case 2:
		return x - 2*int32(block[i-1]) + int32(block[i-2])
	case 3:
		return x - 3*int32(block[i-1]) + 3*int32(block[i-2]) - int32(block[i-3])
	default: // 4
		return x - 4*int32(block[i-1]) + 6*int32(block[i-2]) - 4*int32(block[i-3]) + int32(block[i-4])
	}
}

func zigzag32(v int32) uint32 {
	if v >= 0 {
		return uint32(v) << 1
	}
	return (uint32(-v) << 1) - 1
}

func chooseRiceParam(residuals []int32) (int, int) {
	// Estimate initial k from mean magnitude, then check exact neighbors [k-2, k+2] within [0, 14].
	var absSum uint64
	for _, r := range residuals {
		if r < 0 {
			absSum += uint64(-int64(r))
		} else {
			absSum += uint64(r)
		}
	}
	est := 0
	if len(residuals) > 0 && absSum > 0 {
		mean := float64(absSum) / float64(len(residuals))
		est = int(math.Round(math.Log2(mean * math.Ln2)))
	}
	lo := est - 2
	if lo < 0 {
		lo = 0
	}
	hi := est + 2
	if hi > flacMaxRiceParam {
		hi = flacMaxRiceParam
	}
	bestK := lo
	bestBits := math.MaxInt
	for k := lo; k <= hi; k++ {
		bits := len(residuals) * (k + 1)
		for _, r := range residuals {
			bits += int(zigzag32(r) >> uint(k))
		}
		if bits < bestBits {
			bestBits = bits
			bestK = k
		}
	}
	return bestK, bestBits
}

func encodeFLACUTF8(dst []byte, v uint64) int {
	switch {
	case v < 0x80:
		dst[0] = byte(v)
		return 1
	case v < 0x800:
		dst[0] = 0xC0 | byte(v>>6)
		dst[1] = 0x80 | byte(v&0x3F)
		return 2
	case v < 0x10000:
		dst[0] = 0xE0 | byte(v>>12)
		dst[1] = 0x80 | byte((v>>6)&0x3F)
		dst[2] = 0x80 | byte(v&0x3F)
		return 3
	default:
		dst[0] = 0xF0 | byte(v>>18)
		dst[1] = 0x80 | byte((v>>12)&0x3F)
		dst[2] = 0x80 | byte((v>>6)&0x3F)
		dst[3] = 0x80 | byte(v&0x3F)
		return 4
	}
}

type bitWriter struct {
	out   *bytes.Buffer
	cache uint64
	bits  int
}

func (w *bitWriter) reset(out *bytes.Buffer) {
	w.out = out
	w.cache = 0
	w.bits = 0
}

func (w *bitWriter) writeBits(val uint64, n int) {
	w.cache = (w.cache << uint(n)) | (val & ((uint64(1) << uint(n)) - 1))
	w.bits += n
	for w.bits >= 8 {
		w.bits -= 8
		w.out.WriteByte(byte(w.cache >> uint(w.bits)))
	}
	w.cache &= (uint64(1) << uint(w.bits)) - 1
}

func (w *bitWriter) writeZeros(n int) {
	for n >= 32 {
		w.writeBits(0, 32)
		n -= 32
	}
	if n > 0 {
		w.writeBits(0, n)
	}
}

func (w *bitWriter) flushZero() {
	if w.bits > 0 {
		w.out.WriteByte(byte(w.cache << uint(8-w.bits)))
		w.cache = 0
		w.bits = 0
	}
}

var (
	flacCRC8Table  [256]byte
	flacCRC16Table [256]uint16
)

func init() {
	for i := 0; i < 256; i++ {
		c := byte(i)
		for j := 0; j < 8; j++ {
			if c&0x80 != 0 {
				c = (c << 1) ^ 0x07
			} else {
				c <<= 1
			}
		}
		flacCRC8Table[i] = c

		c16 := uint16(i) << 8
		for j := 0; j < 8; j++ {
			if c16&0x8000 != 0 {
				c16 = (c16 << 1) ^ 0x8005
			} else {
				c16 <<= 1
			}
		}
		flacCRC16Table[i] = c16
	}
}

func flacCRC8(data []byte) byte {
	var crc byte
	for _, b := range data {
		crc = flacCRC8Table[crc^b]
	}
	return crc
}

func flacCRC16(data []byte) uint16 {
	var crc uint16
	for _, b := range data {
		crc = (crc << 8) ^ flacCRC16Table[byte(crc>>8)^b]
	}
	return crc
}
