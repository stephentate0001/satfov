import { runStaticSearch } from './staticSearch'

self.onmessage = (event) => {
  try {
    const { body, catalog, targets, cameras } = event.data
    const results = runStaticSearch(body, catalog, targets, cameras,
      (progress) => self.postMessage({ progress }))
    self.postMessage({ results })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
