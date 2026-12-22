import { matches, selectOffers, variantLabel } from "./offer-view.js";

(() => {
  const $ = selector => document.querySelector(selector);
  const root = document.documentElement;
  const theme = $("#theme-toggle");
  const syncTheme = () => theme.setAttribute("aria-pressed", root.dataset.theme === "dark");
  syncTheme();
  theme.addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    syncTheme();
    try { localStorage.setItem("wx_theme", next); } catch { /* Storage may be disabled. */ }
  });

  const modal = $("#search-modal");
  const input = $("#search-input");
  const results = $("#search-results");
  let index;
  function renderSearch() {
    if (!index) return;
    const items = index.filter(x => matches([x.name, x.sub, x.type].join(" "), input.value)).slice(0, 12);
    results.replaceChildren();
    if (!items.length) results.textContent = "未找到匹配的商品、店铺或攻略";
    for (const item of items) {
      const link = document.createElement("a");
      link.href = item.url;
      if (item.sponsored) link.rel = "sponsored nofollow noopener noreferrer";
      link.innerHTML = '<div><strong></strong><small></small></div><span class="tag good"></span>';
      link.querySelector("strong").textContent = item.name;
      link.querySelector("small").textContent = item.sub;
      link.querySelector(".tag").textContent = item.price || item.type;
      results.append(link);
    }
    results.scrollTop = 0;
  }

  async function openSearch() {
    if (modal.open) return input.select();
    modal.showModal();
    input.select();
    if (!index) {
      results.textContent = "正在加载搜索索引…";
      try {
        const response = await fetch("/search-index.json");
        if (!response.ok) throw new Error();
        index = await response.json();
      } catch {
        results.textContent = "加载失败，请关闭后重新打开搜索";
        return;
      }
    }
    renderSearch();
  }

  $("#search-open").addEventListener("click", openSearch);
  modal.addEventListener("click", e => {
    if (e.target === modal || e.target.closest("button")) modal.close();
  });
  input.addEventListener("input", renderSearch);
  document.addEventListener("keydown", e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSearch();
    } else if (modal.open && !e.isComposing) {
      if (e.key === "Escape") {
        e.preventDefault();
        modal.close();
        return;
      }
      const links = [...results.querySelectorAll("a")];
      if (e.key === "Enter" && e.target === input) links[0]?.click();
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const i = links.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1);
        (links[i] || input).focus();
      }
    }
  });

  function bindFilters(selector, onChange) {
    const buttons = [...document.querySelectorAll(selector)];
    for (const button of buttons) {
      button.addEventListener("click", () => {
        for (const b of buttons) b.setAttribute("aria-pressed", b === button);
        onChange(button);
      });
    }
  }

  // Scroll only the list that owns the item, and only by the clipped distance.
  function reveal(bar, item) {
    if (!item) return;
    const outer = bar.getBoundingClientRect();
    const inner = item.getBoundingClientRect();
    if (bar.scrollWidth > bar.clientWidth) {
      if (inner.left < outer.left) bar.scrollLeft += inner.left - outer.left;
      else if (inner.right > outer.right) bar.scrollLeft += inner.right - outer.right;
    }
    if (bar.scrollHeight > bar.clientHeight) {
      if (inner.top < outer.top) bar.scrollTop += inner.top - outer.top;
      else if (inner.bottom > outer.bottom) bar.scrollTop += inner.bottom - outer.bottom;
    }
  }

  function filterSidebar(button) {
    const id = button.dataset.skuFilter;
    const tabs = button.parentElement;
    for (const tab of tabs.children) tab.setAttribute("aria-pressed", tab === button);
    for (const group of document.querySelectorAll("[data-sku-category]")) {
      group.hidden = id !== "all" && group.dataset.skuCategory !== id;
    }
    reveal(tabs, button);
    const bar = $(".sibling-bar");
    bar.scrollTo(0, 0);
    reveal(bar, bar.querySelector("section:not([hidden]) [aria-current]"));
  }

  document.addEventListener("click", e => {
    const button = e.target.closest(".category-switch button");
    if (!button) return;
    const tabs = $(".category-tabs");
    if (button.dataset.shift) tabs.scrollLeft += Number(button.dataset.shift) * tabs.clientWidth * 0.8;
    else filterSidebar(button);
  });

  function initPage() {
    reveal($(".nav-pills"), $(".nav-pills [aria-current]"));
    reveal($(".sibling-bar"), $(".sibling-bar [aria-current]"));

    // Preserve the column labels when informational tables stack on narrow screens.
    for (const table of document.querySelectorAll(".table-wrap table")) {
      const headings = [...table.tHead.rows[0].cells].map(th => th.textContent);
      for (const row of table.tBodies[0].rows) {
        for (const cell of row.cells) cell.dataset.label = headings[cell.cellIndex];
      }
    }

    const board = $("#relay-rows");
    if (board) {
      const { rows, models, exchange } = JSON.parse($("#relay-data").textContent);
      const elements = new Map([...board.rows].map(row => [row.dataset.slug, row]));
      const sort = $("#relay-sort");
      const model = $("#model");
      const fields = [...document.querySelectorAll(".calc-fields input")];
      const result = $("#costs");
      let filterKey = "all";
      let visible = rows;

      function estimate() {
        if (fields.some(field => !field.validity.valid)) {
          result.textContent = "请在三项费用与用量中输入 0 至 1 亿之间的数字。";
          return;
        }
        const [inputVal, outputVal, monthly] = fields.map(field => field.valueAsNumber);
        const cost = ([i, o]) => inputVal * i + outputVal * o;
        const official = cost(models[model.value].usd) * exchange;
        const quotes = visible.filter(r => r.models[model.value])
          .map(r => ({ name: r.name, price: cost(r.models[model.value]) }))
          .sort((a, b) => a.price - b.price);
        const best = quotes[0];
        const totals = [
          ["官方 API", official], [best ? "中转站 · " + best.name : "中转站暂无同款", best?.price], ["订阅月卡", monthly],
        ];
        const min = Math.min(...totals.map(([, v]) => v ?? Infinity));
        result.replaceChildren();
        for (const [label, value] of totals) {
          const box = document.createElement("div");
          const amount = document.createElement("strong");
          if (value != null && value.toFixed(2) === min.toFixed(2)) {
            box.className = "cheapest";
            box.append("最低 · ");
          }
          amount.textContent = value == null ? "—" : "¥" + value.toFixed(2);
          box.append(label, amount);
          result.append(box);
        }
      }

      function updateBoard() {
        const compare = {
          score: (a, b) => b.score - a.score,
          multiplier: (a, b) => a.multiplier - b.multiplier,
          claude: (a, b) => (a.models.claude?.[0] ?? Infinity) - (b.models.claude?.[0] ?? Infinity),
        };
        visible = rows.filter(row => filterKey === "all" || row[filterKey]).sort(compare[sort.value]);
        board.replaceChildren(...visible.map(row => elements.get(row.slug)));
        estimate();
      }
      bindFilters("[data-relay]", button => {
        filterKey = button.dataset.relay;
        updateBoard();
      });
      for (const field of fields) field.addEventListener("input", estimate);
      model.addEventListener("change", estimate);
      sort.addEventListener("change", updateBoard);
      updateBoard();
    }

    const market = $("#market-table");
    if (market) {
      const groups = [...market.tBodies];
      const sort = $("#home-sort");
      const query = $("#home-kw");
      let category = "all";
      function filter() {
        const bySpec = groups.some(group => matches(group.dataset.spec, query.value));
        for (const group of groups) {
          const { cat, spec, stores } = group.dataset;
          const search = bySpec ? spec : spec + " " + stores;
          group.hidden = (category !== "all" && cat !== category) || !matches(search, query.value);
        }
        $(".empty").hidden = groups.some(group => !group.hidden);
      }

      function reorder() {
        const order = {
          "price-asc": (a, b) => a.dataset.price - b.dataset.price,
          "save-desc": (a, b) => b.dataset.save - a.dataset.save,
          "shops-desc": (a, b) => b.dataset.shops - a.dataset.shops,
        }[sort.value];
        market.append(...(order ? [...groups].sort(order) : groups));
      }

      market.addEventListener("click", e => {
        const row = e.target.closest(".summary");
        const button = row?.querySelector("button");
        if (!button || e.target.closest("a")) return;
        const panel = document.getElementById(button.getAttribute("aria-controls"));
        const open = button.getAttribute("aria-expanded") !== "true";
        row.parentElement.classList.toggle("expanded", open);
        button.setAttribute("aria-expanded", open);
        button.querySelector("span").textContent = open ? "收起低价" : "展开低价";
        panel.inert = !open;
      });

      bindFilters("[data-cat-tab]", button => {
        category = button.dataset.catTab;
        filter();
      });
      query.addEventListener("input", filter);
      sort.addEventListener("change", reorder);
      $(".empty button").addEventListener("click", () => {
        query.value = "";
        $('[data-cat-tab="all"]')?.click();
        filter();
        query.focus();
      });
      reorder();
      filter();
    }

    const offers = $("#offer-table-body");
    if (offers) {
      const stock = $("#filter-instock");
      const merge = $("#filter-merge");
      const query = $("#filter-kw");
      const rows = [...offers.rows];
      const items = rows.map(row => ({
        row, shop_id: row.dataset.shop, in_stock: row.dataset.instock === "1",
        tags: row.dataset.tags.split("|"), text: row.dataset.text,
      }));
      let moved = false;
      const variants = new Map();
      const buttons = [...document.querySelectorAll("[data-tag-filter]")];
      const more = $("#more-tags");
      const selected = new Set();
      function updateTags() {
        const expanded = more?.getAttribute("aria-expanded") === "true";
        let extra = 0;
        for (const button of buttons) {
          const tag = button.dataset.tagFilter;
          const active = tag === "ALL" ? !selected.size : selected.has(tag);
          button.setAttribute("aria-pressed", active);
          const optional = button.hasAttribute("data-extra") && !active;
          if (optional) extra++;
          button.hidden = optional && !expanded;
        }
        if (more) {
          more.hidden = !extra;
          more.textContent = expanded ? "收起" : `更多 ${extra} 个`;
        }
      }
      more?.addEventListener("click", () => {
        more.setAttribute("aria-expanded", more.getAttribute("aria-expanded") !== "true");
        updateTags();
      });
      offers.addEventListener("click", event => {
        const toggle = event.target.closest(".shop-toggle");
        if (!toggle) return;
        const row = toggle.closest("tr");
        const children = variants.get(row);
        const open = toggle.getAttribute("aria-expanded") !== "true";
        toggle.setAttribute("aria-expanded", open);
        toggle.textContent = variantLabel(children.length, open);
        if (open) {
          row.after(...children);
          moved = true;
        }
        for (const child of children) {
          child.hidden = !open;
          child.classList.add("variant");
          child.cells[0].textContent = "↳";
        }
      });
      function filter() {
        const view = selectOffers(items, {
          stockOnly: stock.checked, merge: merge.checked, tags: [...selected], query: query.value,
        });
        if (moved) {
          offers.append(...rows);
          moved = false;
        }
        variants.clear();
        for (const item of items) {
          const { row } = item;
          const entry = view.rows.get(item);
          row.hidden = !entry;
          row.classList.remove("variant");
          if (entry) row.cells[0].textContent = entry.rank;
          let toggle = row.querySelector(".shop-toggle");
          if (!entry?.variants.length) {
            toggle?.remove();
            continue;
          }
          if (!toggle) {
            toggle = document.createElement("button");
            toggle.type = "button";
            toggle.className = "shop-toggle";
            row.querySelector(".tag-list").append(toggle);
          }
          toggle.setAttribute("aria-expanded", "false");
          toggle.textContent = variantLabel(entry.variants.length);
          variants.set(row, entry.variants.map(item => item.row));
        }
        $("#offer-match-count").textContent = view.count;
        $("#offer-visible-count").textContent = view.shopCount;
        $(".empty").hidden = view.count > 0;
      }
      for (const button of buttons) button.addEventListener("click", () => {
        const tag = button.dataset.tagFilter;
        if (tag === "ALL") selected.clear();
        else if (selected.has(tag)) selected.delete(tag);
        else selected.add(tag);
        updateTags();
        filter();
      });
      updateTags();
      query.addEventListener("input", filter);
      stock.addEventListener("change", filter);
      merge.addEventListener("change", filter);
      $(".empty button").addEventListener("click", () => {
        query.value = "";
        stock.checked = false;
        $('[data-tag-filter="ALL"]').click();
        query.focus();
      });
      filter();
    }
  }

  initPage();

  // Instant soft navigation + background prefetch for top nav tabs & internal pages.
  const pageCache = new Map();
  const isSoftLink = a => {
    if (!a || a.target || a.hasAttribute("download")) return false;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return false;
    if (url.pathname.endsWith(".json") || url.pathname.endsWith(".txt") || url.pathname.endsWith(".xml")) return false;
    return true;
  };

  function prefetch(url) {
    const key = new URL(url, location.href).pathname;
    if (pageCache.has(key)) return pageCache.get(key);
    const promise = fetch(key, { headers: { "X-Requested-With": "pjax" } })
      .then(r => (r.ok ? r.text() : Promise.reject()))
      .catch(() => { pageCache.delete(key); return null; });
    pageCache.set(key, promise);
    return promise;
  }

  // Parse just the most recently targeted page ahead of the click. Each
  // document can only be consumed once because navigation moves its nodes.
  let prepared;
  function prepare(path) {
    if (prepared?.path === path) return prepared.doc;
    const doc = prefetch(path).then(html => html && new DOMParser().parseFromString(html, "text/html"));
    prepared = { path, doc };
    return doc;
  }

  // Keep the live sidebar (including focus, filters and both scroll offsets).
  function swapMain(main, next) {
    const sidebar = main.querySelector(".sku-sidebar");
    const incoming = next.querySelector(".sku-sidebar");
    if (!sidebar || !incoming) {
      main.replaceWith(next);
      return;
    }

    const href = incoming.querySelector("[aria-current]")?.getAttribute("href");
    sidebar.querySelector("[aria-current]")?.removeAttribute("aria-current");
    // Only stockout detail pages have a different set of rows.
    const changed = new Set([sidebar, incoming].map(el => el.querySelector("[data-stockout]")?.dataset.skuCategory));
    for (const id of changed) {
      if (!id) continue;
      const selector = `[data-sku-category="${CSS.escape(id)}"]`;
      const group = sidebar.querySelector(selector);
      const replacement = incoming.querySelector(selector);
      replacement.hidden = group.hidden;
      group.replaceWith(replacement);
    }
    const active = href && sidebar.querySelector(`a[href="${CSS.escape(href)}"]`);
    if (href && !active) {
      main.replaceWith(next);
      return;
    }
    active?.setAttribute("aria-current", "page");
    if (active?.closest("[hidden]")) filterSidebar(sidebar.querySelector('[data-sku-filter="all"]'));
    main.querySelector(".sku-main").replaceWith(next.querySelector(".sku-main"));
  }

  function syncHead(doc) {
    document.title = doc.title;
    const selector = 'meta[name="description"], meta[property^="og:"], link[rel="canonical"], script[type="application/ld+json"]';
    for (const node of document.head.querySelectorAll(selector)) node.remove();
    document.head.append(...doc.head.querySelectorAll(selector));
  }

  let navigation = 0;
  async function softNavigate(href, push = true) {
    const request = ++navigation;
    const target = new URL(href, location.href);
    if (push && target.pathname === location.pathname && target.hash) {
      const el = document.getElementById(target.hash.slice(1));
      if (el) el.scrollIntoView({ behavior: "smooth" });
      return;
    }
    const pending = prepare(target.pathname);
    const doc = await pending;
    if (request !== navigation) return;
    if (prepared?.doc === pending) prepared = null;
    if (!doc) { location.href = href; return; }
    const nextMain = doc.querySelector("main.shell");
    const curMain = $("main.shell");
    if (!nextMain || !curMain) { location.href = href; return; }

    syncHead(doc);
    swapMain(curMain, nextMain);

    const nextNav = doc.querySelector("nav.nav-pills");
    const curNav = $("nav.nav-pills");
    if (nextNav && curNav) curNav.replaceWith(nextNav);

    if (push) history.pushState(null, "", target.pathname + target.search + target.hash);
    if (modal.open) modal.close();
    if (target.hash) {
      document.getElementById(target.hash.slice(1))?.scrollIntoView();
    } else window.scrollTo(0, 0);
    initPage();
  }

  document.addEventListener("click", e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target.closest("a");
    if (!isSoftLink(link)) return;
    e.preventDefault();
    softNavigate(link.href, true);
  });

  function warmLink(e) {
    const link = e.target.closest?.("a");
    if (!isSoftLink(link)) return;
    if (link.classList.contains("sib-pill")) prepare(link.pathname);
    else prefetch(link.href);
  }
  document.addEventListener("pointerenter", warmLink, true);
  document.addEventListener("focusin", warmLink);
  document.addEventListener("pointerdown", warmLink);

  window.addEventListener("popstate", () => softNavigate(location.href, false));

  // Warm up all 6 top nav tabs silently after initial paint for 0ms switching.
  const warmTopNav = () => {
    for (const a of document.querySelectorAll("nav.nav-pills a")) {
      const p = new URL(a.href, location.href).pathname;
      if (p !== location.pathname) prefetch(p);
    }
  };
  if ("requestIdleCallback" in window) {
    requestIdleCallback(warmTopNav, { timeout: 1500 });
  } else {
    setTimeout(warmTopNav, 400);
  }
})();
