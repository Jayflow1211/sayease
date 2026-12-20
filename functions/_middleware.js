export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname === "www.sayease.work") {
    url.hostname = "sayease.work";
    return Response.redirect(url.toString(), 301);
  }
  return context.next();
}
