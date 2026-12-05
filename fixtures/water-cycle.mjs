export function waterCycle() {
  return {
    version: 1,
    title: "水循环示意",
    paper: { width: 148, height: 180, margin: 8 },
    rules: { gap: 3 },
    objects: [
      { id: "lake", kind: "symbol", name: "蓄水区", shape: "ring", x: 37, y: 111, size: 16 },
      { id: "cloud", kind: "symbol", name: "凝结区", shape: "triangle", x: 98, y: 42, size: 17 },
      { id: "vapour", kind: "line", name: "上升通路", width: 1.4, pattern: "solid", points: [
        { x: 37, y: 103.65 }, { x: 37, y: 41.41 }, { x: 94.08, y: 41.41 }
      ], binds: {
        start: { object: "lake", point: "n" },
        end: { object: "cloud", point: "nw" }
      } },
      { id: "rain", kind: "line", name: "回落通路", width: 1.4, pattern: "dashed", points: [
        { x: 98, y: 48.67 }, { x: 98, y: 111 }, { x: 44.35, y: 111 }
      ], binds: {
        start: { object: "cloud", point: "s" },
        end: { object: "lake", point: "e" }
      } },
      { id: "lake-label", kind: "braille", name: "蓄水标记", x: 25, y: 125, cells: [3, 25, 11] },
      { id: "cloud-label", kind: "braille", name: "凝结标记", x: 89, y: 21, cells: [9, 19, 26] }
    ],
    legend: [
      { shape: "ring", label: "蓄水区", cells: [3, 25, 11] },
      { shape: "triangle", label: "凝结区", cells: [9, 19, 26] }
    ]
  };
}
