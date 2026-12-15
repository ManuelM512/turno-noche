// Small DOM double for exercising the public mounts and exercise renderers in Node.
export function testDom(t) {
  class Element extends EventTarget {
    constructor(tag = '', text = '') {
      super();
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.dataset = {};
      this.attributes = new Map();
      this.style = { setProperty() {} };
      this.value = '';
      this.text = text;
      const classes = new Set();
      this.classList = {
        add: (...names) => names.forEach((name) => classes.add(name)),
        remove: (...names) => names.forEach((name) => classes.delete(name)),
        contains: (name) => classes.has(name),
        toggle(name, on = !classes.has(name)) {
          if (on) classes.add(name); else classes.delete(name);
          return on;
        },
      };
    }
    get firstChild() { return this.children[0]; }
    get textContent() { return this.text + this.children.map((child) => child.textContent).join(''); }
    set textContent(value) { this.text = String(value); while (this.firstChild) this.firstChild.remove(); }
    append(...nodes) {
      for (const value of nodes) {
        const node = value instanceof Element ? value : new Element('', String(value));
        node.parent = this;
        this.children.push(node);
      }
    }
    remove() {
      if (!this.parent) return;
      this.parent.children.splice(this.parent.children.indexOf(this), 1);
      this.parent = null;
    }
    setAttribute(key, value) {
      this.attributes.set(key, String(value));
      if (key === 'class') this.classList.add(...String(value).split(' '));
    }
    getBoundingClientRect() { return { left: 0, top: 0, width: 109, height: 109 }; }
    getAttribute(key) { return this.attributes.get(key) ?? null; }
    hasAttribute(key) { return this.attributes.has(key); }
    removeAttribute(key) { this.attributes.delete(key); }
    matches(selector) {
      const [tag, cls] = selector.split('.');
      if (cls) return (!tag || this.tagName === tag.toUpperCase()) && this.classList.contains(cls);
      const data = selector.match(/^\[data-([a-z]+)="([^"]+)"\]$/);
      if (data) return String(this.dataset[data[1]]) === data[2];
      return this.tagName === tag.toUpperCase();
    }
    closest(selector) {
      if (selector.split(', ').some((part) => this.matches(part))) return this;
      return this.parent?.closest(selector) || null;
    }
    querySelectorAll(selector) {
      const [first, ...rest] = selector.split(' ');
      return this.children.flatMap((child) => [
        ...(child.matches(first) ? (rest.length ? child.querySelectorAll(rest.join(' ')) : [child]) : []),
        ...child.querySelectorAll(selector),
      ]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    focus() { document.activeElement = this; }
    blur() { if (document.activeElement === this) document.activeElement = null; }
    click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
  }
  const doc = new EventTarget();
  doc.documentElement = new Element('html');
  doc.documentElement.classList.add('rm');
  doc.createElement = (tag) => new Element(tag);
  doc.createElementNS = (_, tag) => new Element(tag);
  doc.createTextNode = (text) => new Element('', text);
  doc.querySelector = (selector) => doc.documentElement.querySelector(selector);
  const previous = { Node: globalThis.Node, document: globalThis.document };
  Object.assign(globalThis, { Node: Element, document: doc });
  t.after(() => Object.assign(globalThis, previous));
  const host = new Element('main');
  doc.documentElement.append(host);
  return host;
}
