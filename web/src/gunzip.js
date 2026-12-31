// Fetches a gzipped data file.
export async function gunzip(url, failed) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(failed)
  const bytes = new Uint8Array(await res.arrayBuffer())
  // Some servers unzip it for us.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
