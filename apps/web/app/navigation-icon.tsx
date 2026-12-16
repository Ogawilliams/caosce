const paths: Record<string, string> = {
  Examinations: "M4 5h16v15H4z M8 3v4 M16 3v4 M4 10h16 M8 14h3 M8 17h6",
  Candidates:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  Examiners: "M8 3h8v5H8z M5 6H4v15h16V6h-1 M8 12h8 M8 16h5",
  Assignments:
    "M9 11l3 3L22 4 M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11",
  Stations: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  Marking: "M12 20h9 M16 3l5 5-12 12-6 1 1-6z M14 5l5 5",
  Delivery: "M8 2v3 M16 2v3 M4 5h16v16H4z M4 10h16 M10 13l5 3-5 3z",
  "Question bank":
    "M12 5c-4-3-8-2-10-1v15c3-1 6-1 10 1 4-2 7-2 10-1V4c-3-1-6-2-10 1z M12 5v15",
  "Question review": "M9 3H4v18h16v-7 M14 3h7v7 M9 15L21 3 M8 8H7 M8 12H7",
  Results: "M4 3v18h17 M8 16v-4 M13 16V8 M18 16V5",
};
export function NavigationIcon({ name }: { name: string }) {
  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name] ?? paths.Stations} />
    </svg>
  );
}
