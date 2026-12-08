import DocumentArchive from "./DocumentArchive";
import OwnerBackoffice from "./OwnerBackoffice";

export default function App() {
  return window.location.pathname.replace(/\/+$/, "") === "/backoffice"
    ? <OwnerBackoffice />
    : <DocumentArchive />;
}
