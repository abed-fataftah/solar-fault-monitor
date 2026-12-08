import { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { isNavigateMessage } from './sw-message'

/** A tapped notification in an open app: the service worker asks us to go to its card. */
export function ServiceWorkerNavigation() {
  const navigate = useNavigate()
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent<unknown>) => {
      if (isNavigateMessage(event.data)) void navigate(event.data.url)
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [navigate])
  return null
}
