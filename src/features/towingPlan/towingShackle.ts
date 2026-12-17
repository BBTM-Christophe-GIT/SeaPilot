// Local coordinates, from the middle of the pin (0, 0) to the crown (8, 0).
// Share the bow profile between the SVG picker and the PDF drawing.
export const bowReach = 8;
export const bowStart = [0, -1.84] as const;
export const bowCurves = [
  [2.4, -1.12, 3.35, -2.25, 5.45, -2.25],
  [6.9, -2.25, bowReach, -1.38, bowReach, 0],
  [bowReach, 1.38, 6.9, 2.25, 5.45, 2.25],
  [3.35, 2.25, 2.4, 1.12, 0, 1.84],
] as const;
