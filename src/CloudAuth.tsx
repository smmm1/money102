import { useEffect, useState } from "react"
import MobileWorkspace from "./MobileWorkspace"
import Windows7Desktop from "./Windows7Desktop"
import Windows7SystemPanels from "./Windows7SystemPanels"
import { WindowsExplorerProvider } from "./WindowsExplorer"

export default function Money102GuestShell() {
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 700px)").matches)

  useEffect(() => {
    const media = window.matchMedia("(max-width: 700px)")
    const update = () => setIsMobile(media.matches)
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])

  return <WindowsExplorerProvider>
    {isMobile ? <MobileWorkspace /> : <>
      <Windows7Desktop standalone={false} />
      <Windows7SystemPanels />
    </>}
  </WindowsExplorerProvider>
}
