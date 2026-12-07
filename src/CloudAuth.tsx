import DesktopWorkspace from "./DesktopWorkspace"
import MobileWorkspace from "./MobileWorkspace"
import { WindowsExplorerProvider } from "./WindowsExplorer"

export default function Money102GuestShell() {
  return (
    <WindowsExplorerProvider>
      <MobileWorkspace />
      <DesktopWorkspace />
    </WindowsExplorerProvider>
  )
}
