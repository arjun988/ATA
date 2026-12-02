import { redirect } from "next/navigation";

export default function LearnRedirect() {
  redirect("/talk?new=1");
}
