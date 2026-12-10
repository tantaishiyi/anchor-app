// 逐字比较两段文字（2026-10-18，「润色」的红笔批改用）。Myers 差分：改得少就很快；
// 改动超过 maxEdits 处说明几乎是重写了，返回 null，界面就不标红、只给全文。
export type Piece = { t: string; k: 'same' | 'add' | 'del' };

export function diffText(a: string, b: string, maxEdits = 1500): Piece[] | null {
  const A = [...a], B = [...b], n = A.length, m = B.length, max = n + m, off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= Math.min(max, maxEdits); d++) {
    trace.push(v.slice()); // 这一轮开始前的快照，回溯要用
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && A[x] === B[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) return backtrack(trace, A, B, off);
    }
  }
  return null;
}

function backtrack(trace: Int32Array[], A: string[], B: string[], off: number): Piece[] {
  const out: Piece[] = [];
  const push = (t: string, k: Piece['k']) => { const last = out[out.length - 1]; if (last && last.k === k) last.t = t + last.t; else out.push({ t, k }); };
  let x = A.length, y = B.length;
  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d], k = x - y;
    const down = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]);
    const pk = down ? k + 1 : k - 1;
    const px = d === 0 ? 0 : v[off + pk], py = d === 0 ? 0 : px - pk;
    while (x > px && y > py) { push(A[x - 1], 'same'); x--; y--; }
    if (d > 0) { if (down) push(B[y - 1], 'add'); else push(A[x - 1], 'del'); x = px; y = py; }
  }
  return out.reverse();
}

/** 改了几处：连续的增删算一处。 */
export const countEdits = (p: Piece[]) => p.filter((x, i) => x.k !== 'same' && (i === 0 || p[i - 1].k === 'same')).length;
