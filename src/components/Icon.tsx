const paths = {
  mic: "M8 6a4 4 0 1 1 8 0v5a4 4 0 1 1-8 0ZM4 10v1a8 8 0 0 0 16 0v-1M12 19v3m-3 0h6",
  menu: "M2 8h20M2 16h20",
  plus: "M5 12h14M12 5v14",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2 5.5 5 5",
  lens: "M14.8 12a6.4 6.4 0 1 1-12.8 0 6.4 6.4 0 1 1 12.8 0Zm7.2 0a6.4 6.4 0 1 1-12.8 0 6.4 6.4 0 1 1 12.8 0Z",
  undo: "M9 4 3 10l6 6M3 10h11a7 7 0 0 1 7 7v2",
  ticket: "M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-2-1-2 1-3-1-3 1-2-1-2 1ZM9 9h6m-6 4h5",
  arrow: "M3 12h18m-7-7 7 7-7 7",
  back: "M21 12H3m7-7-7 7 7 7",
  next: "M5 19 19 5M6 5h13v13",
  send: "M12 21V3m-7 7 7-7 7 7",
  close: "M5 5l14 14M19 5 5 19",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6Zm0 0v14",
  notes: "M6 3h13a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 0v18m4-13h4m-4 4h3",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z",
  dice: "m5 6 11-3q2-.5 2.5 1.5l3 11q.5 2-1.5 2.5L9 21q-2 .5-2.5-1.5l-3-11Q3 6.5 5 6ZM8 9v.4m4.5 2.4v.4m4.5 2.4v.4",
  shuffle: "M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3",
  reload: "M20 11a8 8 0 0 0-14-4L4 9m0-5v5h5m-5 4a8 8 0 0 0 14 4l2-2m0 5v-5h-5",
  pin: "M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z",
  pen: "m4 16 13-13 4 4L8 20l-5 1Zm11-11 4 4",
  trash: "M3 6h18m-15 0 1 15h10l1-15m-8 4v7m4-7v7M9 6V3h6v3",
  photo: "M4 6h4l1-2h6l1 2h4q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V8q0-2 2-2Zm12 7a4 4 0 1 0-8 0 4 4 0 1 0 8 0Z",
  box: "m12 2 9 5v10l-9 5-9-5V7Zm0 20V12L3 7m9 5 9-5m-4 2L8 4",
  coffee: "M3 9h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6Zm14 1h2a3 3 0 0 1 0 6h-2M6 3v2m4-3v3m4-2v2",
  stop: "M6 6h12v12H6Z",
  pause: "M8 5v14m8-14v14",
  down: "M5 9l7 7 7-7",
  check: "m4 12 5 5L20 6",
};
export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={name === "dice" ? 2 : 1.55} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}

export function Mark() {
  return <svg width="50" height="27" viewBox="0 0 100 51" fill="currentColor" aria-hidden="true">
    {Array.from({ length: 18 }, (_, i) => <path key={i} d="M50 50 45.96.4A50 50 0 0 1 54.04.4Z"
      transform={`rotate(${i * 10 - 85} 50 50)`}/>)}
  </svg>;
}
