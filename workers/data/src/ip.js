// Adressen slik den telles: en IPv6-adresse som sitt /64-nett, siden en vanlig kunde har et helt /64 og kan bytte
// adresse fritt innenfor det.
export function ipNet(ip) {
  const s = String(ip ?? "").trim().toLowerCase();
  if (!s.includes(":")) return s;
  const [head, tail = ""] = s.split("::");
  const h = head ? head.split(":") : [], t = tail ? tail.split(":") : [];
  const groups = s.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(":") + "::/64";
}
