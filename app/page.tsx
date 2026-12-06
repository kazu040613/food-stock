import App from "@/components/App";
import MfaGate from "@/components/MfaGate";

export default function Page() {
  return <MfaGate><App /></MfaGate>;
}
