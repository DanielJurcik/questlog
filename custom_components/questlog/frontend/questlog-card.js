// ../../node_modules/@lit/reactive-element/css-tag.js
var f = globalThis, p = f.ShadowRoot && (f.ShadyCSS === void 0 || f.ShadyCSS.nativeShadow) && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype, h = Symbol(), x = /* @__PURE__ */ new WeakMap(), i = class {
	constructor(e, t, n) {
		if (this._$cssResult$ = !0, n !== h) throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");
		this.cssText = e, this.t = t;
	}
	get styleSheet() {
		let e = this.o, t = this.t;
		if (p && e === void 0) {
			let n = t !== void 0 && t.length === 1;
			n && (e = x.get(t)), e === void 0 && ((this.o = e = new CSSStyleSheet()).replaceSync(this.cssText), n && x.set(t, e));
		}
		return e;
	}
	toString() {
		return this.cssText;
	}
}, a = (e) => new i(typeof e == "string" ? e : e + "", void 0, h), o = (e, ...t) => new i(e.length === 1 ? e[0] : t.reduce((t, n, r) => t + ((e) => {
	if (!0 === e._$cssResult$) return e.cssText;
	if (typeof e == "number") return e;
	throw Error("Value passed to 'css' function must be a 'css' function result: " + e + ". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.");
})(n) + e[r + 1], e[0]), e, h), s = (e, t) => {
	if (p) e.adoptedStyleSheets = t.map((e) => e instanceof CSSStyleSheet ? e : e.styleSheet);
	else for (let n of t) {
		let t = document.createElement("style"), r = f.litNonce;
		r !== void 0 && t.setAttribute("nonce", r), t.textContent = n.cssText, e.appendChild(t);
	}
}, c = p ? (e) => e : (e) => e instanceof CSSStyleSheet ? ((e) => {
	let t = "";
	for (let n of e.cssRules) t += n.cssText;
	return a(t);
})(e) : e, 
// ../../node_modules/@lit/reactive-element/reactive-element.js
{ is: l, defineProperty: u, getOwnPropertyDescriptor: d, getOwnPropertyNames: ee, getOwnPropertySymbols: te, getPrototypeOf: ne } = Object, e = globalThis, t = e.trustedTypes, m = t ? t.emptyScript : "", n = e.reactiveElementPolyfillSupport, g = (e, t) => e, _ = {
	toAttribute(e, t) {
		switch (t) {
			case Boolean:
				e = e ? m : null;
				break;
			case Object:
			case Array: e = e == null ? e : JSON.stringify(e);
		}
		return e;
	},
	fromAttribute(e, t) {
		let n = e;
		switch (t) {
			case Boolean:
				n = e !== null;
				break;
			case Number:
				n = e === null ? null : Number(e);
				break;
			case Object:
			case Array: try {
				n = JSON.parse(e);
			} catch {
				n = null;
			}
		}
		return n;
	}
}, v = (e, t) => !l(e, t), y = {
	attribute: !0,
	type: String,
	converter: _,
	reflect: !1,
	useDefault: !1,
	hasChanged: v
};
Symbol.metadata ??= Symbol("metadata"), e.litPropertyMetadata ??= /* @__PURE__ */ new WeakMap();
var b = class extends HTMLElement {
	static addInitializer(e) {
		this._$Ei(), (this.l ??= []).push(e);
	}
	static get observedAttributes() {
		return this.finalize(), this._$Eh && [...this._$Eh.keys()];
	}
	static createProperty(e, t = y) {
		if (t.state && (t.attribute = !1), this._$Ei(), this.prototype.hasOwnProperty(e) && ((t = Object.create(t)).wrapped = !0), this.elementProperties.set(e, t), !t.noAccessor) {
			let n = Symbol(), r = this.getPropertyDescriptor(e, n, t);
			r !== void 0 && u(this.prototype, e, r);
		}
	}
	static getPropertyDescriptor(e, t, n) {
		let { get: r, set: i } = d(this.prototype, e) ?? {
			get() {
				return this[t];
			},
			set(e) {
				this[t] = e;
			}
		};
		return {
			get: r,
			set(t) {
				let a = r?.call(this);
				i?.call(this, t), this.requestUpdate(e, a, n);
			},
			configurable: !0,
			enumerable: !0
		};
	}
	static getPropertyOptions(e) {
		return this.elementProperties.get(e) ?? y;
	}
	static _$Ei() {
		if (this.hasOwnProperty(g("elementProperties"))) return;
		let e = ne(this);
		e.finalize(), e.l !== void 0 && (this.l = [...e.l]), this.elementProperties = new Map(e.elementProperties);
	}
	static finalize() {
		if (this.hasOwnProperty(g("finalized"))) return;
		if (this.finalized = !0, this._$Ei(), this.hasOwnProperty(g("properties"))) {
			let e = this.properties, t = [...ee(e), ...te(e)];
			for (let n of t) this.createProperty(n, e[n]);
		}
		let e = this[Symbol.metadata];
		if (e !== null) {
			let t = litPropertyMetadata.get(e);
			if (t !== void 0) for (let [e, n] of t) this.elementProperties.set(e, n);
		}
		this._$Eh = /* @__PURE__ */ new Map();
		for (let [e, t] of this.elementProperties) {
			let n = this._$Eu(e, t);
			n !== void 0 && this._$Eh.set(n, e);
		}
		this.elementStyles = this.finalizeStyles(this.styles);
	}
	static finalizeStyles(e) {
		let t = [];
		if (Array.isArray(e)) {
			let n = new Set(e.flat(1 / 0).reverse());
			for (let e of n) t.unshift(c(e));
		} else e !== void 0 && t.push(c(e));
		return t;
	}
	static _$Eu(e, t) {
		let n = t.attribute;
		return !1 === n ? void 0 : typeof n == "string" ? n : typeof e == "string" ? e.toLowerCase() : void 0;
	}
	constructor() {
		super(), this._$Ep = void 0, this.isUpdatePending = !1, this.hasUpdated = !1, this._$Em = null, this._$Ev();
	}
	_$Ev() {
		this._$ES = new Promise((e) => this.enableUpdating = e), this._$AL = /* @__PURE__ */ new Map(), this._$E_(), this.requestUpdate(), this.constructor.l?.forEach((e) => e(this));
	}
	addController(e) {
		(this._$EO ??= /* @__PURE__ */ new Set()).add(e), this.renderRoot !== void 0 && this.isConnected && e.hostConnected?.();
	}
	removeController(e) {
		this._$EO?.delete(e);
	}
	_$E_() {
		let e = /* @__PURE__ */ new Map(), t = this.constructor.elementProperties;
		for (let n of t.keys()) this.hasOwnProperty(n) && (e.set(n, this[n]), delete this[n]);
		e.size > 0 && (this._$Ep = e);
	}
	createRenderRoot() {
		let e = this.shadowRoot ?? this.attachShadow(this.constructor.shadowRootOptions);
		return s(e, this.constructor.elementStyles), e;
	}
	connectedCallback() {
		this.renderRoot ??= this.createRenderRoot(), this.enableUpdating(!0), this._$EO?.forEach((e) => e.hostConnected?.());
	}
	enableUpdating(e) {}
	disconnectedCallback() {
		this._$EO?.forEach((e) => e.hostDisconnected?.());
	}
	attributeChangedCallback(e, t, n) {
		this._$AK(e, n);
	}
	_$ET(e, t) {
		let n = this.constructor.elementProperties.get(e), r = this.constructor._$Eu(e, n);
		if (r !== void 0 && !0 === n.reflect) {
			let i = (n.converter?.toAttribute === void 0 ? _ : n.converter).toAttribute(t, n.type);
			this._$Em = e, i == null ? this.removeAttribute(r) : this.setAttribute(r, i), this._$Em = null;
		}
	}
	_$AK(e, t) {
		let n = this.constructor, r = n._$Eh.get(e);
		if (r !== void 0 && this._$Em !== r) {
			let e = n.getPropertyOptions(r), i = typeof e.converter == "function" ? { fromAttribute: e.converter } : e.converter?.fromAttribute === void 0 ? _ : e.converter;
			this._$Em = r;
			let a = i.fromAttribute(t, e.type);
			this[r] = a ?? this._$Ej?.get(r) ?? a, this._$Em = null;
		}
	}
	requestUpdate(e, t, n, r = !1, i) {
		if (e !== void 0) {
			let a = this.constructor;
			if (!1 === r && (i = this[e]), n ??= a.getPropertyOptions(e), !((n.hasChanged ?? v)(i, t) || n.useDefault && n.reflect && i === this._$Ej?.get(e) && !this.hasAttribute(a._$Eu(e, n)))) return;
			this.C(e, t, n);
		}
		!1 === this.isUpdatePending && (this._$ES = this._$EP());
	}
	C(e, t, { useDefault: n, reflect: r, wrapped: i }, a) {
		n && !(this._$Ej ??= /* @__PURE__ */ new Map()).has(e) && (this._$Ej.set(e, a ?? t ?? this[e]), !0 !== i || a !== void 0) || (this._$AL.has(e) || (this.hasUpdated || n || (t = void 0), this._$AL.set(e, t)), !0 === r && this._$Em !== e && (this._$Eq ??= /* @__PURE__ */ new Set()).add(e));
	}
	async _$EP() {
		this.isUpdatePending = !0;
		try {
			await this._$ES;
		} catch (e) {
			Promise.reject(e);
		}
		let e = this.scheduleUpdate();
		return e != null && await e, !this.isUpdatePending;
	}
	scheduleUpdate() {
		return this.performUpdate();
	}
	performUpdate() {
		if (!this.isUpdatePending) return;
		if (!this.hasUpdated) {
			if (this.renderRoot ??= this.createRenderRoot(), this._$Ep) {
				for (let [e, t] of this._$Ep) this[e] = t;
				this._$Ep = void 0;
			}
			let e = this.constructor.elementProperties;
			if (e.size > 0) for (let [t, n] of e) {
				let { wrapped: e } = n, r = this[t];
				!0 !== e || this._$AL.has(t) || r === void 0 || this.C(t, void 0, n, r);
			}
		}
		let e = !1, t = this._$AL;
		try {
			(e = this.shouldUpdate(t)) ? (this.willUpdate(t), this._$EO?.forEach((e) => e.hostUpdate?.()), this.update(t)) : this._$EM();
		} catch (t) {
			throw e = !1, this._$EM(), t;
		}
		e && this._$AE(t);
	}
	willUpdate(e) {}
	_$AE(e) {
		this._$EO?.forEach((e) => e.hostUpdated?.()), this.hasUpdated || (this.hasUpdated = !0, this.firstUpdated(e)), this.updated(e);
	}
	_$EM() {
		this._$AL = /* @__PURE__ */ new Map(), this.isUpdatePending = !1;
	}
	get updateComplete() {
		return this.getUpdateComplete();
	}
	getUpdateComplete() {
		return this._$ES;
	}
	shouldUpdate(e) {
		return !0;
	}
	update(e) {
		this._$Eq &&= this._$Eq.forEach((e) => this._$ET(e, this[e])), this._$EM();
	}
	updated(e) {}
	firstUpdated(e) {}
};
b.elementStyles = [], b.shadowRootOptions = { mode: "open" }, b[g("elementProperties")] = /* @__PURE__ */ new Map(), b[g("finalized")] = /* @__PURE__ */ new Map(), n?.({ ReactiveElement: b }), (e.reactiveElementVersions ??= []).push("2.1.2");
// ../../node_modules/lit-html/lit-html.js
var r = globalThis, S = (e) => e, C = r.trustedTypes, w = C ? C.createPolicy("lit-html", { createHTML: (e) => e }) : void 0, T = "$lit$", E = `lit$${Math.random().toFixed(9).slice(2)}$`, D = "?" + E, re = `<${D}>`, O = document, k = () => O.createComment(""), A = (e) => e === null || typeof e != "object" && typeof e != "function", j = Array.isArray, M = "[ 	\n\f\r]", N = /<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g, P = /-->/g, F = />/g, I = RegExp(`>|${M}(?:([^\\s"'>=/]+)(${M}*=${M}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`, "g"), L = /'/g, R = /"/g, z = /^(?:script|style|textarea|title)$/i, B = (e) => (t, ...n) => ({
	_$litType$: e,
	strings: t,
	values: n
}), V = B(1), H = B(2), U = Symbol.for("lit-noChange"), W = Symbol.for("lit-nothing"), G = /* @__PURE__ */ new WeakMap(), K = O.createTreeWalker(O, 129);
function q(e, t) {
	if (!j(e) || !e.hasOwnProperty("raw")) throw Error("invalid template strings array");
	return w === void 0 ? t : w.createHTML(t);
}
var ie = (e, t) => {
	let n = e.length - 1, r = [], i, a = t === 2 ? "<svg>" : t === 3 ? "<math>" : "", o = N;
	for (let t = 0; t < n; t++) {
		let n = e[t], s, c, l = -1, u = 0;
		for (; u < n.length && (o.lastIndex = u, (c = o.exec(n)) !== null);) u = o.lastIndex, o === N ? c[1] === "!--" ? o = P : c[1] === void 0 ? c[2] === void 0 ? c[3] !== void 0 && (o = I) : (z.test(c[2]) && (i = RegExp("</" + c[2], "g")), o = I) : o = F : o === I ? c[0] === ">" ? (o = i ?? N, l = -1) : c[1] === void 0 ? l = -2 : (l = o.lastIndex - c[2].length, s = c[1], o = c[3] === void 0 ? I : c[3] === "\"" ? R : L) : o === R || o === L ? o = I : o === P || o === F ? o = N : (o = I, i = void 0);
		let d = o === I && e[t + 1].startsWith("/>") ? " " : "";
		a += o === N ? n + re : l >= 0 ? (r.push(s), n.slice(0, l) + T + n.slice(l) + E + d) : n + E + (l === -2 ? t : d);
	}
	return [q(e, a + (e[n] || "<?>") + (t === 2 ? "</svg>" : t === 3 ? "</math>" : "")), r];
}, J = class e {
	constructor({ strings: t, _$litType$: n }, r) {
		let i;
		this.parts = [];
		let a = 0, o = 0, s = t.length - 1, c = this.parts, [l, u] = ie(t, n);
		if (this.el = e.createElement(l, r), K.currentNode = this.el.content, n === 2 || n === 3) {
			let e = this.el.content.firstChild;
			e.replaceWith(...e.childNodes);
		}
		for (; (i = K.nextNode()) !== null && c.length < s;) {
			if (i.nodeType === 1) {
				if (i.hasAttributes()) for (let e of i.getAttributeNames()) if (e.endsWith(T)) {
					let t = u[o++], n = i.getAttribute(e).split(E), r = /([.?@])?(.*)/.exec(t);
					c.push({
						type: 1,
						index: a,
						name: r[2],
						strings: n,
						ctor: r[1] === "." ? oe : r[1] === "?" ? se : r[1] === "@" ? ce : Z
					}), i.removeAttribute(e);
				} else e.startsWith(E) && (c.push({
					type: 6,
					index: a
				}), i.removeAttribute(e));
				if (z.test(i.tagName)) {
					let e = i.textContent.split(E), t = e.length - 1;
					if (t > 0) {
						i.textContent = C ? C.emptyScript : "";
						for (let n = 0; n < t; n++) i.append(e[n], k()), K.nextNode(), c.push({
							type: 2,
							index: ++a
						});
						i.append(e[t], k());
					}
				}
			} else if (i.nodeType === 8) {
				if (i.data === D) c.push({
					type: 2,
					index: a
				});
				else {
					let e = -1;
					for (; (e = i.data.indexOf(E, e + 1)) !== -1;) c.push({
						type: 7,
						index: a
					}), e += E.length - 1;
				}
			}
			a++;
		}
	}
	static createElement(e, t) {
		let n = O.createElement("template");
		return n.innerHTML = e, n;
	}
};
function Y(e, t, n = e, r) {
	if (t === U) return t;
	let i = r === void 0 ? n._$Cl : n._$Co?.[r], a = A(t) ? void 0 : t._$litDirective$;
	return i?.constructor !== a && (i?._$AO?.(!1), a === void 0 ? i = void 0 : (i = new a(e))._$AT(e, n, r), r === void 0 ? n._$Cl = i : (n._$Co ??= [])[r] = i), i !== void 0 && (t = Y(e, i._$AS(e, t.values), i, r)), t;
}
var ae = class {
	constructor(e, t) {
		this._$AV = [], this._$AN = void 0, this._$AD = e, this._$AM = t;
	}
	get parentNode() {
		return this._$AM.parentNode;
	}
	get _$AU() {
		return this._$AM._$AU;
	}
	u(e) {
		let { el: { content: t }, parts: n } = this._$AD, r = (e?.creationScope ?? O).importNode(t, !0);
		K.currentNode = r;
		let i = K.nextNode(), a = 0, o = 0, s = n[0];
		for (; s !== void 0;) {
			if (a === s.index) {
				let t;
				s.type === 2 ? t = new X(i, i.nextSibling, this, e) : s.type === 1 ? t = new s.ctor(i, s.name, s.strings, this, e) : s.type === 6 && (t = new le(i, this, e)), this._$AV.push(t), s = n[++o];
			}
			a !== s?.index && (i = K.nextNode(), a++);
		}
		return K.currentNode = O, r;
	}
	p(e) {
		let t = 0;
		for (let n of this._$AV) n !== void 0 && (n.strings === void 0 ? n._$AI(e[t]) : (n._$AI(e, n, t), t += n.strings.length - 2)), t++;
	}
}, X = class e {
	get _$AU() {
		return this._$AM?._$AU ?? this._$Cv;
	}
	constructor(e, t, n, r) {
		this.type = 2, this._$AH = W, this._$AN = void 0, this._$AA = e, this._$AB = t, this._$AM = n, this.options = r, this._$Cv = r?.isConnected ?? !0;
	}
	get parentNode() {
		let e = this._$AA.parentNode, t = this._$AM;
		return t !== void 0 && e?.nodeType === 11 && (e = t.parentNode), e;
	}
	get startNode() {
		return this._$AA;
	}
	get endNode() {
		return this._$AB;
	}
	_$AI(e, t = this) {
		e = Y(this, e, t), A(e) ? e === W || e == null || e === "" ? (this._$AH !== W && this._$AR(), this._$AH = W) : e !== this._$AH && e !== U && this._(e) : e._$litType$ === void 0 ? e.nodeType === void 0 ? ((e) => j(e) || typeof e?.[Symbol.iterator] == "function")(e) ? this.k(e) : this._(e) : this.T(e) : this.$(e);
	}
	O(e) {
		return this._$AA.parentNode.insertBefore(e, this._$AB);
	}
	T(e) {
		this._$AH !== e && (this._$AR(), this._$AH = this.O(e));
	}
	_(e) {
		this._$AH !== W && A(this._$AH) ? this._$AA.nextSibling.data = e : this.T(O.createTextNode(e)), this._$AH = e;
	}
	$(e) {
		let { values: t, _$litType$: n } = e, r = typeof n == "number" ? this._$AC(e) : (n.el === void 0 && (n.el = J.createElement(q(n.h, n.h[0]), this.options)), n);
		if (this._$AH?._$AD === r) this._$AH.p(t);
		else {
			let e = new ae(r, this), n = e.u(this.options);
			e.p(t), this.T(n), this._$AH = e;
		}
	}
	_$AC(e) {
		let t = G.get(e.strings);
		return t === void 0 && G.set(e.strings, t = new J(e)), t;
	}
	k(t) {
		j(this._$AH) || (this._$AH = [], this._$AR());
		let n = this._$AH, r, i = 0;
		for (let a of t) i === n.length ? n.push(r = new e(this.O(k()), this.O(k()), this, this.options)) : r = n[i], r._$AI(a), i++;
		i < n.length && (this._$AR(r && r._$AB.nextSibling, i), n.length = i);
	}
	_$AR(e = this._$AA.nextSibling, t) {
		for (this._$AP?.(!1, !0, t); e !== this._$AB;) {
			let t = S(e).nextSibling;
			S(e).remove(), e = t;
		}
	}
	setConnected(e) {
		this._$AM === void 0 && (this._$Cv = e, this._$AP?.(e));
	}
}, Z = class {
	get tagName() {
		return this.element.tagName;
	}
	get _$AU() {
		return this._$AM._$AU;
	}
	constructor(e, t, n, r, i) {
		this.type = 1, this._$AH = W, this._$AN = void 0, this.element = e, this.name = t, this._$AM = r, this.options = i, n.length > 2 || n[0] !== "" || n[1] !== "" ? (this._$AH = Array(n.length - 1).fill(/* @__PURE__ */ new String()), this.strings = n) : this._$AH = W;
	}
	_$AI(e, t = this, n, r) {
		let i = this.strings, a = !1;
		if (i === void 0) e = Y(this, e, t, 0), (a = !A(e) || e !== this._$AH && e !== U) && (this._$AH = e);
		else {
			let r = e, o, s;
			for (e = i[0], o = 0; o < i.length - 1; o++) (s = Y(this, r[n + o], t, o)) === U && (s = this._$AH[o]), a ||= !A(s) || s !== this._$AH[o], s === W ? e = W : e !== W && (e += (s ?? "") + i[o + 1]), this._$AH[o] = s;
		}
		a && !r && this.j(e);
	}
	j(e) {
		e === W ? this.element.removeAttribute(this.name) : this.element.setAttribute(this.name, e ?? "");
	}
}, oe = class extends Z {
	constructor() {
		super(...arguments), this.type = 3;
	}
	j(e) {
		this.element[this.name] = e === W ? void 0 : e;
	}
}, se = class extends Z {
	constructor() {
		super(...arguments), this.type = 4;
	}
	j(e) {
		this.element.toggleAttribute(this.name, !!e && e !== W);
	}
}, ce = class extends Z {
	constructor(e, t, n, r, i) {
		super(e, t, n, r, i), this.type = 5;
	}
	_$AI(e, t = this) {
		if ((e = Y(this, e, t, 0) ?? W) === U) return;
		let n = this._$AH, r = e === W && n !== W || e.capture !== n.capture || e.once !== n.once || e.passive !== n.passive, i = e !== W && (n === W || r);
		r && this.element.removeEventListener(this.name, this, n), i && this.element.addEventListener(this.name, this, e), this._$AH = e;
	}
	handleEvent(e) {
		typeof this._$AH == "function" ? this._$AH.call(this.options?.host ?? this.element, e) : this._$AH.handleEvent(e);
	}
}, le = class {
	constructor(e, t, n) {
		this.element = e, this.type = 6, this._$AN = void 0, this._$AM = t, this.options = n;
	}
	get _$AU() {
		return this._$AM._$AU;
	}
	_$AI(e) {
		Y(this, e);
	}
};
(0, r.litHtmlPolyfillSupport)?.(J, X), (r.litHtmlVersions ??= []).push("3.3.3");
var ue = (e, t, n) => {
	let r = n?.renderBefore ?? t, i = r._$litPart$;
	if (i === void 0) {
		let e = n?.renderBefore ?? null;
		r._$litPart$ = i = new X(t.insertBefore(k(), e), e, void 0, n ?? {});
	}
	return i._$AI(e), i;
}, 
// ../../node_modules/lit-element/lit-element.js
Q = globalThis, $ = class extends b {
	constructor() {
		super(...arguments), this.renderOptions = { host: this }, this._$Do = void 0;
	}
	createRenderRoot() {
		let e = super.createRenderRoot();
		return this.renderOptions.renderBefore ??= e.firstChild, e;
	}
	update(e) {
		let t = this.render();
		this.hasUpdated || (this.renderOptions.isConnected = this.isConnected), super.update(e), this._$Do = ue(t, this.renderRoot, this.renderOptions);
	}
	connectedCallback() {
		super.connectedCallback(), this._$Do?.setConnected(!0);
	}
	disconnectedCallback() {
		super.disconnectedCallback(), this._$Do?.setConnected(!1);
	}
	render() {
		return U;
	}
};
$._$litElement$ = !0, $.finalized = !0, Q.litElementHydrateSupport?.({ LitElement: $ }), (0, Q.litElementPolyfillSupport)?.({ LitElement: $ }), (Q.litElementVersions ??= []).push("4.2.2");
// src/questlog-card.ts
var de = H`<path d="M12 2.5c.6 3.2 4.8 5.6 4.8 10.4A4.8 4.8 0 0 1 12 17.7a4.8 4.8 0 0 1-4.8-4.8c0-2.3 1.2-3.6 2.2-4.7.3 1.6 1 2.4 1.9 2.8C11 8.6 11 5 12 2.5Z" fill="currentColor"/>`, et = class extends $ {
	static {
		this.properties = {
			hass: { attribute: !1 },
			_config: { state: !0 },
			_items: { state: !0 },
			_busy: { state: !0 }
		};
	}
	constructor() {
		super(), this._items = [], this._busy = /* @__PURE__ */ new Set();
	}
	setConfig(e) {
		if (!e) throw Error("Invalid configuration");
		if (e.todo_entity && !e.todo_entity.startsWith("todo.")) throw Error("todo_entity must be a to-do entity, like todo.chores");
		this._config = e;
	}
	static getStubConfig(e) {
		let t = Object.keys(e.states).find((t) => t.startsWith("todo.") && e.entities?.[t]?.platform === "questlog");
		return t ? { todo_entity: t } : {};
	}
	getCardSize() {
		return 3 + Math.ceil(this._items.length / 2);
	}
	connectedCallback() {
		super.connectedCallback(), this._subscribe();
	}
	disconnectedCallback() {
		super.disconnectedCallback(), this._unsubscribe?.(), this._unsubscribe = void 0, this._subscribedTo = void 0;
	}
	updated() {
		this._subscribe();
	}
	async _subscribe() {
		let e = this._config?.todo_entity;
		if (this.hass && e && this._subscribedTo !== e && this.isConnected) {
			this._unsubscribe?.(), this._subscribedTo = e;
			try {
				this._unsubscribe = await this.hass.connection.subscribeMessage((e) => this._items = e.items, {
					type: "todo/item/subscribe",
					entity_id: e
				});
			} catch (t) {
				this._subscribedTo = void 0, console.warn("QuestLog card: could not subscribe to", e, t);
			}
		}
	}
	_members() {
		return Object.values(this.hass.states).filter((e) => typeof e.attributes.questlog_member_id == "string").map((e) => {
			let t = e.attributes;
			return {
				entityId: e.entity_id,
				name: String(t.member_name),
				level: Number(e.state) || 1,
				progress: Number(t.xp_into_level) / (Number(t.xp_for_next_level) || 1),
				streak: Number(t.streak) || 0,
				weekXp: Number(t.week_xp) || 0,
				rank: t.rank === null || t.rank === void 0 ? null : Number(t.rank),
				doneToday: Number(t.completed_today) || 0,
				topSkill: function(e) {
					if (!Array.isArray(e) || e.length === 0) return null;
					let t = e[0];
					return t.name ? `${t.name} level ${t.level ?? 1}` : null;
				}(e.attributes.skills)
			};
		}).sort((e, t) => (e.rank ?? 99) - (t.rank ?? 99) || t.weekXp - e.weekXp);
	}
	async _complete(e) {
		if (!this._busy.has(e.uid)) {
			this._busy = new Set(this._busy).add(e.uid);
			try {
				await this.hass.callService("todo", "update_item", {
					item: e.uid,
					status: "completed"
				}, { entity_id: this._config.todo_entity });
			} finally {
				let t = new Set(this._busy);
				t.delete(e.uid), this._busy = t;
			}
		}
	}
	_moreInfo(e) {
		this.dispatchEvent(new CustomEvent("hass-more-info", {
			detail: { entityId: e },
			bubbles: !0,
			composed: !0
		}));
	}
	_formatDue(e) {
		if (!e) return "";
		let t = this.hass.locale?.language, n = new Date(e.length === 10 ? `${e}T23:59:00` : e), r = /* @__PURE__ */ new Date(), i = n.toDateString() === r.toDateString(), a = n.getTime() < Date.now(), o = e.length === 10 ? i ? "Today" : n.toLocaleDateString(t, {
			weekday: "short",
			day: "numeric",
			month: "short"
		}) : i ? n.toLocaleTimeString(t, {
			hour: "numeric",
			minute: "2-digit"
		}) : n.toLocaleDateString(t, {
			weekday: "short",
			hour: "numeric",
			minute: "2-digit"
		});
		return V`<span class=${a ? "due overdue" : "due"}>${o}</span>`;
	}
	render() {
		if (!this._config || !this.hass) return W;
		let e = this._members(), t = this._config.todo_entity ? this.hass.states[this._config.todo_entity] : void 0, n = this._items.filter((e) => e.status === "needs_action"), r = this._config.max_items ?? 8, i = this._config.title ?? t?.attributes.friendly_name ?? "QuestLog";
		return V`<ha-card>
      <div class="header">${i}</div>

      ${e.length === 0 ? V`<p class="empty">No QuestLog members found. Is the QuestLog integration set up?</p>` : V`<ul class="board">
            ${e.map((e) => V`<li>
                <button class="member" @click=${() => this._moreInfo(e.entityId)}>
                  <span class="rank">${e.rank ?? ""}</span>
                  ${function(e, t, n) {
			let r = 2 * Math.PI * 44;
			return V`<svg class="patch" viewBox="0 0 100 100" width=${n} height=${n} role="img" aria-label="Level ${e}">
    ${H`
      <circle cx="50" cy="50" r="49" fill="var(--ql-moss)"/>
      <circle cx="50" cy="50" r="${44}" fill="none" stroke="var(--ql-on-moss)" stroke-opacity=".2" stroke-width="7"/>
      <circle cx="50" cy="50" r="${44}" fill="none" stroke="var(--ql-marigold)" stroke-width="7" stroke-linecap="round"
        stroke-dasharray="${r * Math.min(Math.max(t, 0), 1)} ${r}" transform="rotate(-90 50 50)"/>
      <circle cx="50" cy="50" r="35" fill="none" stroke="var(--ql-marigold)" stroke-width="2" stroke-dasharray="3.2 3.4"/>
      <text x="50" y="50" dy=".35em" text-anchor="middle" font-weight="800" font-size="${e > 99 ? 28 : 38}" fill="var(--ql-on-moss)">${e}</text>
    `}
  </svg>`;
		}(e.level, e.progress, 40)}
                  <span class="name"
                    >${e.name}${e.topSkill ? V`<span class="done">${e.topSkill}</span>` : W}${e.doneToday > 0 ? V`<span class="done">${e.doneToday} done today</span>` : W}</span
                  >
                  ${e.streak > 0 ? V`<span class="streak"><svg viewBox="0 0 24 24" width="16" height="16">${de}</svg>${e.streak}</span>` : W}
                  <span class="xp">${e.weekXp} XP</span>
                </button>
              </li>`)}
          </ul>`}

      ${this._config.todo_entity ? t ? V`<ul class="tasks">
              ${n.length === 0 ? V`<li class="empty">All done. Nice work.</li>` : W}
              ${n.slice(0, r).map((e) => V`<li>
                  <button
                    class="check"
                    ?disabled=${this._busy.has(e.uid)}
                    aria-label="Complete ${e.summary}"
                    @click=${() => this._complete(e)}
                  ></button>
                  <span class="summary">${e.summary}</span>
                  ${this._formatDue(e.due)}
                </li>`)}
              ${n.length > r ? V`<li class="more">${n.length - r} more in ${i}</li>` : W}
            </ul>` : V`<p class="empty">Entity ${this._config.todo_entity} not found.</p>` : W}
    </ha-card>`;
	}
	static {
		this.styles = o`
    :host {
      --ql-moss: #3e6b4f;
      --ql-on-moss: #ffffff;
      --ql-marigold: #f2b233;
      --ql-berry: #b8325a;
    }
    ha-card {
      padding: 4px 0 8px;
    }
    .header {
      padding: 12px 16px 4px;
      font-size: 20px;
      font-weight: 700;
      color: var(--primary-text-color);
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0 8px;
    }
    .board li + li,
    .tasks li + li {
      border-top: 1px solid var(--divider-color);
    }
    .member {
      all: unset;
      box-sizing: border-box;
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px;
      cursor: pointer;
      border-radius: 10px;
      color: var(--primary-text-color);
    }
    .member:focus-visible {
      outline: 2px solid var(--primary-color);
    }
    .rank {
      width: 14px;
      text-align: center;
      font-weight: 700;
      color: var(--secondary-text-color);
    }
    .patch {
      flex: none;
    }
    .name {
      flex: 1;
      min-width: 0;
      font-weight: 600;
      display: flex;
      flex-direction: column;
    }
    .done {
      font-weight: 400;
      font-size: 13px;
      color: var(--secondary-text-color);
    }
    .streak {
      display: flex;
      align-items: center;
      gap: 2px;
      font-weight: 700;
      color: var(--ql-berry);
    }
    .xp {
      min-width: 64px;
      text-align: right;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .tasks {
      margin-top: 8px;
      border-top: 2px solid var(--divider-color);
      padding-top: 4px;
    }
    .tasks li {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 8px;
      color: var(--primary-text-color);
    }
    .check {
      flex: none;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      border: 2px solid var(--secondary-text-color);
      background: none;
      cursor: pointer;
      padding: 0;
    }
    .check:hover,
    .check:focus-visible {
      border-color: var(--ql-moss);
      background: color-mix(in srgb, var(--ql-moss) 20%, transparent);
    }
    .check:disabled {
      background: var(--ql-moss);
      border-color: var(--ql-moss);
    }
    .summary {
      flex: 1;
      min-width: 0;
    }
    .due {
      font-size: 13px;
      color: var(--secondary-text-color);
      white-space: nowrap;
    }
    .due.overdue {
      color: var(--ql-berry);
      font-weight: 700;
    }
    .empty,
    .more {
      padding: 8px 16px;
      color: var(--secondary-text-color);
    }
  `;
	}
};
customElements.get("questlog-card") || customElements.define("questlog-card", et), window.customCards = window.customCards ?? [], window.customCards.some((e) => e.type === "questlog-card") || window.customCards.push({
	type: "questlog-card",
	name: "QuestLog",
	description: "Household leaderboard and chores from QuestLog.",
	preview: !0
});
