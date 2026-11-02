import { Capacitor } from '@capacitor/core'

/** Build-time mode keeps the packaged app distinct from the public website. */
export function useNativeApp() {
  return useRuntimeConfig().public.appBuild || Capacitor.isNativePlatform()
}
