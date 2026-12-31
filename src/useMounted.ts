import { useEffect, useRef } from 'react'

/** A ref that is true while the component is on screen, for checks after slow requests. */
export function useMounted() {
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  return mounted
}
