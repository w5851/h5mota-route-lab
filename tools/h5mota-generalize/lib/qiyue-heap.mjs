const precedes = (a, b) => a.priority < b.priority || (a.priority === b.priority && a.tie < b.tie);

export class MinHeap {
  entries = [];

  get size() {
    return this.entries.length;
  }

  push(value, priority, tie = 0) {
    const entry = { value, priority, tie };
    const a = this.entries;
    let i = a.length;
    a.push(entry);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!precedes(entry, a[parent])) break;
      a[i] = a[parent];
      i = parent;
    }
    a[i] = entry;
  }

  pop() {
    const a = this.entries;
    const first = a[0];
    const last = a.pop();
    if (a.length === 0) return first;
    let i = 0;
    for (let left = 1; left < a.length; left = 2 * i + 1) {
      const right = left + 1;
      const child = right < a.length && precedes(a[right], a[left]) ? right : left;
      if (!precedes(a[child], last)) break;
      a[i] = a[child];
      i = child;
    }
    a[i] = last;
    return first;
  }
}

export class SearchFrontier {
  #first = new MinHeap();
  #last = new MinHeap();
  #groups = new Map();
  #order = 0;
  size = 0;
  dropped = 0;

  constructor(limit, groupLimit) {
    if (!(limit > 0) || !(groupLimit > 0)) throw new Error("Frontier limits must be positive");
    this.limit = limit;
    this.groupLimit = groupLimit;
  }

  #remove(entry) {
    entry.active = false;
    this.size--;
    const group = this.#groups.get(entry.key);
    if (group) {
      group.delete(entry);
      if (!group.size) this.#groups.delete(entry.key);
    }
    entry.onRemove?.(entry);
  }

  push(value, priority, key, onRemove) {
    const entry = { value, priority, key, tie: this.#order++, active: true, onRemove };
    if (this.groupLimit < Infinity) {
      const group = this.#groups.get(key) ?? new Set();
      if (group.size >= this.groupLimit) {
        let worst;
        for (const item of group) if (!worst || precedes(worst, item)) worst = item;
        this.dropped++;
        if (!worst || !precedes(entry, worst)) return null;
        this.#remove(worst);
      }
      this.#groups.set(key, group);
      group.add(entry);
    }
    this.size++;
    this.#first.push(entry, priority, entry.tie);
    if (this.limit < Infinity) this.#last.push(entry, -priority, -entry.tie);
    if (this.size > this.limit) {
      let worst;
      do worst = this.#last.pop().value; while (!worst.active);
      this.#remove(worst);
      this.dropped++;
    }
    return entry.active ? entry : null;
  }

  remove(entry) {
    if (entry.active) this.#remove(entry);
  }

  pop() {
    for (const queue of [this.#first, this.#last]) {
      if (queue.size < 8192 || queue.size <= 3 * this.size) continue;
      const entries = queue.entries;
      queue.entries = [];
      for (const entry of entries) {
        if (entry.value.active) queue.push(entry.value, entry.priority, entry.tie);
      }
    }
    if (!this.size) return undefined;
    let best;
    do best = this.#first.pop().value; while (!best.active);
    this.#remove(best);
    return best.value;
  }
}
