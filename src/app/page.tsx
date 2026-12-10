import { Suspense } from "react";
import { Wizard } from "@/components/Wizard";

export default function Home() {
  return (
    <Suspense fallback={null}>
      <Wizard />
    </Suspense>
  );
}
