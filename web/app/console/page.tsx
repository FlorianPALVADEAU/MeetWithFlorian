import { notFound } from "next/navigation";
import Console from "./console";

/** Raw events, timings and sheets, to check the API by hand. Development only. */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Console />;
}
