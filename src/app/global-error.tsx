"use client";

import NextError from "next/error";
import { useEffect } from "react";
import { reportClientError } from "@/site/analytics-client";

export default function GlobalError({ error }: Readonly<{ error: unknown }>) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <NextError statusCode={0} />
      </body>
    </html>
  );
}
