"use client";
import { Trash2 } from "lucide-react";
import { deleteReview } from "@/lib/admin-actions";
import { useAct } from "../_ui";

export default function DeleteReview({ id }: { id: string }) {
  const { pending, act } = useAct();
  return (
    <button type="button" disabled={pending} onClick={() => confirm("Delete this review? This can't be undone.") && act(() => deleteReview(id), "Review deleted")} className="btn-ghost text-xs text-red-600" aria-label="Delete review">
      <Trash2 className="size-4" />Delete
    </button>
  );
}
