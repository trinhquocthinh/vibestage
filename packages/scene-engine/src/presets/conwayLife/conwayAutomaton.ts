export const CONWAY_GRID_COLS = 32;
export const CONWAY_GRID_ROWS = 40;
export const CONWAY_HERO_GENERATIONS = 12;

export interface ConwayBoardSnapshot {
  readonly cols: number;
  readonly rows: number;
  readonly cells: Uint8Array;
  readonly ages: Uint8Array;
  readonly generation: number;
}

export interface ConwayAutomatonInstance {
  readonly snapshot: () => ConwayBoardSnapshot;
  readonly step: () => ConwayBoardSnapshot;
}

function hashSeedString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

function nextPseudoRandom(state: { value: number }): number {
  let x = state.value;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.value = x >>> 0;
  return state.value / 4294967296;
}

function stampGlider(
  cells: Uint8Array,
  ages: Uint8Array,
  cols: number,
  rows: number,
  ox: number,
  oy: number,
): void {
  const offsets: readonly [number, number][] = [
    [1, 0],
    [2, 1],
    [0, 2],
    [1, 2],
    [2, 2],
  ];
  for (const [dx, dy] of offsets) {
    const col = (((ox + dx) % cols) + cols) % cols;
    const row = (((oy + dy) % rows) + rows) % rows;
    const idx = row * cols + col;
    cells[idx] = 1;
    ages[idx] = Math.max(ages[idx] ?? 0, 1);
  }
}

function seedInitialCells(
  cells: Uint8Array,
  ages: Uint8Array,
  cols: number,
  rows: number,
  density: number,
  seedText: string,
): void {
  const rng = { value: hashSeedString(`${density.toFixed(2)}:${seedText}`) };
  for (let i = 0; i < cols * rows; i += 1) {
    if (nextPseudoRandom(rng) < density) {
      cells[i] = 1;
      ages[i] = 1;
    }
  }
  stampGlider(cells, ages, cols, rows, 4, 4);
  stampGlider(cells, ages, cols, rows, Math.floor(cols * 0.55), Math.floor(rows * 0.25));
}

function countToroidalNeighbors(
  cells: Uint8Array,
  cols: number,
  rows: number,
  col: number,
  row: number,
): number {
  let count = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    const nr = (row + dy + rows) % rows;
    const rowBase = nr * cols;
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      count += cells[rowBase + ((col + dx + cols) % cols)] ?? 0;
    }
  }
  return count;
}

// Tính một thế hệ Conway B3/S23 thuần không cấp phát bộ nhớ mới, trả về số tế bào sống và số ô đổi trạng thái.
export function stepB3S23Raw(
  cols: number,
  rows: number,
  currentCells: Uint8Array,
  currentAges: Uint8Array,
  nextCells: Uint8Array,
  nextAges: Uint8Array,
): { aliveCount: number; changedCount: number } {
  let aliveCount = 0;
  let changedCount = 0;

  for (let row = 0; row < rows; row += 1) {
    const base = row * cols;
    for (let col = 0; col < cols; col += 1) {
      const idx = base + col;
      const alive = currentCells[idx] ?? 0;
      const neighbors = countToroidalNeighbors(currentCells, cols, rows, col, row);
      const survive = alive === 1 && (neighbors === 2 || neighbors === 3);
      const born = alive === 0 && neighbors === 3;
      const nextAlive = survive || born ? 1 : 0;

      nextCells[idx] = nextAlive;
      nextAges[idx] = nextAlive === 1 ? (alive === 1 ? Math.min(255, (currentAges[idx] ?? 1) + 1) : 1) : 0;
      if (nextAlive === 1) aliveCount += 1;
      if (nextAlive !== alive) changedCount += 1;
    }
  }

  return { aliveCount, changedCount };
}

// Tạo bộ mô phỏng Conway dùng hai cặp Uint8Array hoán đổi không sinh rác bộ nhớ ở 60 FPS.
export function createConwayAutomaton(
  density: number,
  seedText: string,
  cols = CONWAY_GRID_COLS,
  rows = CONWAY_GRID_ROWS,
): ConwayAutomatonInstance {
  let cellsA = new Uint8Array(cols * rows);
  let agesA = new Uint8Array(cols * rows);
  let cellsB = new Uint8Array(cols * rows);
  let agesB = new Uint8Array(cols * rows);
  let generation = 0;

  seedInitialCells(cellsA, agesA, cols, rows, density, seedText);

  return {
    snapshot: () => ({ cols, rows, cells: cellsA, ages: agesA, generation }),
    step() {
      const stats = stepB3S23Raw(cols, rows, cellsA, agesA, cellsB, agesB);
      [cellsA, cellsB] = [cellsB, cellsA];
      [agesA, agesB] = [agesB, agesA];
      generation += 1;

      if (stats.aliveCount < 18 || stats.changedCount === 0) {
        const shift = (generation * 5) % Math.max(1, cols - 4);
        stampGlider(cellsA, agesA, cols, rows, shift, (generation * 3) % Math.max(1, rows - 4));
        stampGlider(cellsA, agesA, cols, rows, (shift + 13) % cols, (generation * 7 + 5) % rows);
      }

      return { cols, rows, cells: cellsA, ages: agesA, generation };
    },
  };
}

// Tạo ảnh tĩnh chuẩn tại thế hệ 12 làm fallback tĩnh sạch & khung hình HeroKeyframe (DA17 §3, BR-005).
export function createHeroConwaySnapshot(density: number, seedText: string): ConwayBoardSnapshot {
  const automaton = createConwayAutomaton(density, seedText);
  let snap = automaton.snapshot();
  for (let i = 0; i < CONWAY_HERO_GENERATIONS; i += 1) {
    snap = automaton.step();
  }
  return {
    cols: snap.cols,
    rows: snap.rows,
    cells: snap.cells.slice(),
    ages: snap.ages.slice(),
    generation: snap.generation,
  };
}
