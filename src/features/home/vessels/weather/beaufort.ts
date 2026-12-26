// Lower bounds in whole knots, https://weather.metoffice.gov.uk/guides/coast-and-sea/beaufort-scale
export function beaufort(speed: number) {
  return [1, 4, 7, 11, 17, 22, 28, 34, 41, 48, 56, 64].filter(min => Math.round(speed) >= min).length;
}
