// A 2:1 isometric (dimetric) projection for the minigames that draw the ground turned 45° and squashed to half height
// (D47: the víly's ditch; the třezalka uses it unchanged). Pure, no Pixi: nothing here knows about ditches, brooks,
// dragons or the field's size, and there is no camera (a game that needs a moving view adds an offset to `top`).
//
// Ground coordinates (u, v) in tiles: u along the columns, v along the rows; a cell (col, row) is the square
// [col, col+1] × [row, row+1]. Screen: x = top.x + (u − v)·W/2, y = top.y + (u + v)·W/4, where `top` is the ground
// origin's screen point (a grid's top vertex) and W the tile width.

/** The projection of tiles `tileW` wide with the ground origin at the screen point `top`. */
export function createIso({ tileW, top }) {
  const hw = tileW / 2;
  const hh = tileW / 4;
  const toGround = (x, y) => {
    const a = (x - top.x) / hw;
    const b = (y - top.y) / hh;
    return { u: (a + b) / 2, v: (b - a) / 2 };
  };
  return {
    tileW,
    top,
    toScreen: (u, v) => ({ x: top.x + (u - v) * hw, y: top.y + (u + v) * hh }),
    toGround,
    /** The cell under a screen point, or null outside the cols × rows grid. */
    cellAt(x, y, cols, rows) {
      const { u, v } = toGround(x, y);
      const col = Math.floor(u);
      const row = Math.floor(v);
      return col >= 0 && col < cols && row >= 0 && row < rows ? { col, row } : null;
    },
    /** The affine map ground → screen for a container whose drawing units are `unit` tiles (Pixi's Matrix order:
     *  x' = a·x + c·y + tx, y' = b·x + d·y + ty). */
    groundMatrix: (unit = 1) => ({ a: hw * unit, b: hh * unit, c: -hw * unit, d: hh * unit, tx: top.x, ty: top.y }),
  };
}

/** The diamond of a cols × rows grid with its top vertex at y `topY`, its bottom vertex at y `bottomY` and its left
 *  vertex at x `leftX`: the tile width and the top vertex as a point (for createIso). */
export function fitDiamond(cols, rows, { topY, bottomY, leftX }) {
  const tileW = (4 * (bottomY - topY)) / (cols + rows);
  return { tileW, top: { x: leftX + (rows * tileW) / 2, y: topY } };
}

/** The draw order of things standing on the ground: higher is nearer. */
export const depth = (u, v) => u + v;

/** The draw order of cells (ties on one screen row broken by col; cols < 64). */
export const depthKey = (col, row) => (col + row) * 64 + col;

/** A cell's four screen corners: top, right, bottom, left. */
export function diamond(col, row, iso) {
  return [iso.toScreen(col, row), iso.toScreen(col + 1, row), iso.toScreen(col + 1, row + 1), iso.toScreen(col, row + 1)];
}

/** The ground point in the cell's square widened by `slop` tiles on every side (strict edges). */
export function inSquare(u, v, col, row, slop) {
  return u > col - slop && u < col + 1 + slop && v > row - slop && v < row + 1 + slop;
}

/** The screen point in the rectangle above the cell's centre line up to `height`, from `left` to the left of the
 *  cell's centre to `right` to its right (strict edges): the box of a picture standing on the cell. */
export function inArtRect(x, y, col, row, iso, left, right, height) {
  const c = iso.toScreen(col + 0.5, row + 0.5);
  return x > c.x - left && x < c.x + right && y < c.y && y > c.y - height;
}
