import { trackOrder } from "@/services/commerce";
import { handleApiError, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * Server-Sent Events endpoint for live order tracking updates.
 * Re-computes lazy simulator status periodically and closes when terminal.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser(req);
    const { id } = await context.params;
    // Validate ownership up front so unauthorized callers get 404/401 immediately.
    const initial = await trackOrder(user.id, id);

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        let closed = false;
        let lastStatus = "";

        const send = (payload: unknown) => {
          if (closed) return;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };

        send(initial);
        lastStatus = initial.status;

        if (initial.status === "DELIVERED" || initial.status === "CANCELLED") {
          closed = true;
          controller.close();
          return;
        }

        const interval = setInterval(async () => {
          if (closed || req.signal.aborted) {
            clearInterval(interval);
            if (!closed) {
              closed = true;
              controller.close();
            }
            return;
          }
          try {
            const current = await trackOrder(user.id, id);
            if (current.status !== lastStatus) {
              lastStatus = current.status;
              send(current);
            } else {
              controller.enqueue(encoder.encode(": keepalive\n\n"));
            }
            if (current.status === "DELIVERED" || current.status === "CANCELLED") {
              clearInterval(interval);
              closed = true;
              controller.close();
            }
          } catch {
            clearInterval(interval);
            if (!closed) {
              closed = true;
              controller.close();
            }
          }
        }, 3000);

        req.signal.addEventListener("abort", () => {
          clearInterval(interval);
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // ignore already closed
            }
          }
        });
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
