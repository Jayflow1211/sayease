declare namespace chrome {
  namespace storage {
    interface StorageArea {
      get(key: string | string[]): Promise<Record<string, unknown>>
      set(items: Record<string, unknown>): Promise<void>
    }
    const local: StorageArea
    const onChanged: {
      addListener(callback: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void): void
    }
  }

  namespace runtime {
    function sendMessage(message: unknown): Promise<unknown>
    function openOptionsPage(): Promise<void>
    function getURL(path: string): string
    const id: string | undefined
    type MessageSender = { tab?: { id?: number; windowId?: number }; frameId?: number }
    const onMessage: {
      addListener(
        callback: (
          message: unknown,
          sender: MessageSender,
          sendResponse: (response: unknown) => void,
        ) => boolean | void,
      ): void
    }
    const onInstalled: { addListener(callback: (details: { reason: string }) => void): void }
    const onStartup: { addListener(callback: () => void): void }
  }

  namespace offscreen {
    function hasDocument(): Promise<boolean>
    function createDocument(parameters: { url: string; reasons: string[]; justification: string }): Promise<void>
  }

  namespace sidePanel {
    function setPanelBehavior(behavior: { openPanelOnActionClick: boolean }): Promise<void>
    function open(options: { windowId?: number; tabId?: number }): Promise<void>
  }

  namespace tabs {
    type Tab = { id?: number; windowId: number; active: boolean }
    function create(properties: { url: string }): Promise<Tab>
    function query(query: { active?: boolean; currentWindow?: boolean; lastFocusedWindow?: boolean }): Promise<Tab[]>
    function sendMessage(tabId: number, message: unknown, options?: { frameId?: number }): Promise<unknown>
    const onActivated: { addListener(callback: (info: { tabId: number; windowId: number }) => void): void }
    const onUpdated: { addListener(callback: (tabId: number, info: { status?: string }) => void): void }
  }

  namespace commands {
    type Command = { name?: string; description?: string; shortcut?: string }
    function getAll(): Promise<Command[]>
    const onCommand: { addListener(callback: (command: string, tab?: tabs.Tab) => void): void }
  }

  namespace windows {
    function getCurrent(): Promise<{ id?: number }>
  }
}
