"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

// The login form posts natively to /api/login, so useFormStatus can't see it;
// listen for the submit event instead.
export default function LoginButton() {
  const ref = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onSubmit = () => setPending(true);
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, []);

  return (
    <Button ref={ref} type="submit" disabled={pending}>
      {pending && <Spinner />} Sign in
    </Button>
  );
}
