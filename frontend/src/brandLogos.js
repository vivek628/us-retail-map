const KNOWN_LOGOS = {
  DG: "/brand-logos/dg.png",
  FD: "/brand-logos/fd.png",
  DT: "/brand-logos/dt.png",
  W: "/brand-logos/w.png",
};

export function getBrandLogoUrl(brandInitial) {
  return KNOWN_LOGOS[brandInitial] ?? null;
}
