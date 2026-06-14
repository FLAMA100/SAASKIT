"use client";

import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();

  useEffect(() => {
    console.error("Dashboard error", { digest: error.digest, message: error.message });
  }, [error]);

  return (
    <div className="max-w-md mx-auto py-12 text-center space-y-4">
      <div className="mx-auto h-12 w-12 rounded-full bg-destructive/15 flex items-center justify-center">
        <svg
          className="h-6 w-6 text-destructive"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 5zm0 9a1 1 0 100-2 1 1 0 000 2z"
            clipRule="evenodd"
          />
        </svg>
      </div>
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="text-sm text-muted-foreground">
          We&apos;ve been notified. Try again, or head back to your dashboard.
        </p>
      </div>
      <div className="flex gap-2 justify-center">
        <Button variant="outline" onClick={reset}>
          Try again
        </Button>
        <Button onClick={() => router.push("/dashboard")}>Go to dashboard</Button>
      </div>
      {error.digest && (
        <p className="text-xs text-muted-foreground font-mono">Error ID: {error.digest}</p>
      )}
    </div>
  );
}
