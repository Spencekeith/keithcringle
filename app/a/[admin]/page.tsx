import { Suspense } from "react";
import SetupClient from "@/components/SetupClient";

export default function OrganizerPage() {
  return (
    <Suspense>
      <SetupClient />
    </Suspense>
  );
}
