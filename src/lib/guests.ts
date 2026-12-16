export const guests = [
  { id: "husserl", name: "埃德蒙德·胡塞尔", short: "胡塞尔", latin: "Edmund Husserl", field: "现象学", number: "01" },
  { id: "lacan", name: "雅克·拉康", short: "拉康", latin: "Jacques Lacan", field: "精神分析", number: "02" },
  { id: "zizek", name: "斯拉沃热·齐泽克", short: "齐泽克", latin: "Slavoj Žižek", field: "意识形态批判", number: "03" },
  { id: "merleau-ponty", name: "莫里斯·梅洛-庞蒂", short: "梅洛-庞蒂", latin: "Maurice Merleau-Ponty", field: "身体现象学", number: "04" },
] as const;

export const library = {
  id: "all", name: "在场", short: "在场", latin: "Philosopher’s Café", field: "全部视角", number: "00",
} as const;
export const perspectives = [library, ...guests];
export type Guest = (typeof perspectives)[number];
export type GuestId = Guest["id"];
export const guestById = (id: string) => perspectives.find(guest => guest.id === id);
export const viewLabel = (view: Guest) => view.id === "all" ? view.field : view.short;
