"use client";

export default function DeleteButton({ title }: { title: string }) {
  return (
    <button
      className="btn btn-danger"
      onClick={(e) => {
        if (!confirm(`Delete "${title}"? This cannot be undone.`)) e.preventDefault();
      }}
    >
      Delete
    </button>
  );
}
