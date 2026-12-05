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
        { x: 38, y: 93 }, { x: 38, y: 43 }, { x: 81, y: 43 }
      ] },
      { id: "rain", kind: "line", name: "回落通路", width: 1.4, pattern: "dashed", points: [
        { x: 98, y: 58 }, { x: 98, y: 108 }, { x: 52, y: 108 }
      ] },
      { id: "lake-label", kind: "braille", name: "蓄水标记", x: 25, y: 125, cells: [3, 25, 11] },
      { id: "cloud-label", kind: "braille", name: "凝结标记", x: 89, y: 21, cells: [9, 19, 26] }
    ],
    legend: [
      { shape: "ring", label: "蓄水区", cells: [3, 25, 11] },
      { shape: "triangle", label: "凝结区", cells: [9, 19, 26] }
    ]
  };
}
