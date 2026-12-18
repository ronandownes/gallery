/* Text & Tests — the public site uses local PDFs or the paired image archive.
 * The private edition serves full page images with the same contents and numbering.
 * Never send file bytes or chosen filenames to the server.
 */
(() => {
  "use strict";
  const book = document.currentScript.dataset.book;
  const files = window.textTestsFiles;
  const upper = book.toUpperCase();
  const number = book.slice(-1);
  const local = location.protocol === "file:";
  const get = id => document.getElementById(id);
  const storageKey = id => id + ":" + files[id].sha256;

  // Verify exact editions before slicing. Only decode the page being viewed.
  async function digest(blob) {
    const hash = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, "0")).join("");
  }

  async function identify(file) {
    const spec = files[book];
    if (file.size === spec.size && await digest(file) === spec.sha256) {
      return {[book]: {blob: file.slice(), zip: false}};
    }
    const result = {};
    if (file.size >= files.tt5.zipEnd) {
      for (const [name, data] of Object.entries(files)) {
        const part = file.slice(data.zipStart, data.zipEnd);
        if (await digest(part) !== data.zipHash) return null;
        result[name] = {blob: part, zip: true};
      }
      return result;
    }
    return null;
  }

  function spans(data, zip) {
    if (!zip) return data.pages;
    let pos = 0;
    return data.pages.map(([, length]) => {
      const offset = pos;
      pos += length + data.zipStep;
      return [offset, length];
    });
  }

  function database(mode, action) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("gallery-text-tests", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("books");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        try {
          const transaction = db.transaction("books", mode);
          transaction.oncomplete = () => { db.close(); resolve(read?.result); };
          transaction.onabort = () => { db.close(); reject(transaction.error); };
          const read = action(transaction.objectStore("books"));
        } catch (error) { db.close(); reject(error); }
      };
    });
  }

  window.createLocalReader = ({config, loadPage, toggleTOC, pageImage}) => {
    const chapters = config.toc.chapters;
    const answers = chapters[chapters.length - 1];
    const front = ["Cover", "ii", "iii", "iv", "v", "vi"];
    const last = config.pages.length - 1;
    const offset = config.pageOffset;
    const indexOfPage = page => Number(page) - 1 + offset;
    const printed = index => index + 1 - offset;
    const direct = config.imgBase === "webp" || config.imgBase === "https://raw.githubusercontent.com/ronandownes/gallery/tt4-captures/tt4/webp";
    const blank = index => direct && index < last && printed(index) > answers.end;
    const label = index => front[index] || (index === last ? "Back" : blank(index) ? "Blank" : String(printed(index)));
    const fromHash = () => {
      const page = new URLSearchParams(location.hash.slice(1)).get("page");
      if (page === "back") return last;
      if (front.includes(page)) return front.indexOf(page);
      const index = indexOfPage(page);
      return Number.isInteger(index) && index >= offset && index < last ? index : 0;
    };
    const urls = new Map();
    let sourceFile, ranges, busy = false;
    const ready = () => direct || local || !!sourceFile;
    const source = index => {
      if (direct || local) return config.imgBase + "/" + config.pages[index];
      if (!sourceFile) return "cover.webp";
      if (!urls.has(index)) {
        const [start, size] = ranges[index];
        urls.set(index, URL.createObjectURL(sourceFile.slice(start, start + size, "image/jpeg")));
      }
      return urls.get(index);
    };
    window.galleryPrintedImage = n => ready() ? source(indexOfPage(n)) : null;
    const container = get("toc-content");
    const sidebarElement = document.querySelector(".toc-sidebar");
    const viewer = document.querySelector(".viewer");
    const sidebar = show => {
      sidebarElement.inert = !show;
      get("toc-btn").setAttribute("aria-expanded", String(show));
    };
    const go = index => {
      loadPage(index);
      toggleTOC(false);
    };
    const textOf = entry => [entry.code, entry.title].filter(Boolean).join(" ");
    const normal = s => s.toLowerCase().replace(/[^a-z0-9.]+/g, " ").trim();

    function render() {
      get("toc-close").setAttribute("aria-label", "Close contents");
      sidebarElement.querySelector("h2").textContent = upper + " · Contents";
      const head = document.createElement("div");
      head.className = "tt-links";
      head.innerHTML = `<input type="search" id="tt-search" placeholder="Find a topic or section" aria-label="Find a topic or section">
        <nav aria-label="Book shortcuts"><button data-at="0">Cover</button><button data-at="2">Contents</button><button data-at="5">Preface</button><button data-at="${indexOfPage(answers.start)}">Answers</button></nav>`;
      container.before(head);
      head.querySelectorAll("button").forEach(button => button.onclick = () => go(+button.dataset.at));
      for (const chapter of chapters) {
        const group = document.createElement("div");
        group.className = "toc-chapter";
        group.dataset.search = normal(textOf(chapter));
        const header = document.createElement("div");
        header.className = "toc-chapter-header";
        const expand = document.createElement("button");
        expand.className = "chapter-expand";
        expand.setAttribute("aria-label", "Sections in " + chapter.title);
        expand.setAttribute("aria-expanded", "false");
        expand.textContent = "▶";
        expand.onclick = () => expand.setAttribute("aria-expanded", String(group.classList.toggle("expanded")));
        function entryButton(entry, cls) {
          const button = document.createElement("button");
          button.className = cls;
          button.dataset.start = entry.start;
          button.dataset.end = entry.end;
          button.dataset.search = normal(textOf(entry));
          const code = document.createElement("b");
          code.textContent = entry.code;
          const name = document.createElement("span");
          name.textContent = entry.title;
          const position = document.createElement("small");
          position.textContent = entry.start;
          button.append(code, name, position);
          button.onclick = () => go(indexOfPage(entry.start));
          return button;
        }
        header.append(expand, entryButton(chapter, "toc-chapter-title"));
        const sections = document.createElement("div");
        sections.className = "toc-sections";
        for (const section of chapter.sections) sections.append(entryButton(section, "toc-section"));
        group.append(header, sections);
        container.append(group);
      }
      const empty = document.createElement("p");
      empty.className = "toc-no-data";
      empty.textContent = "No matching sections";
      empty.hidden = true;
      container.append(empty);
      const search = get("tt-search");
      search.oninput = () => {
        const q = normal(search.value);
        let matches = 0;
        for (const group of container.querySelectorAll(".toc-chapter")) {
          const all = !q || group.dataset.search.includes(q);
          let found = all;
          for (const item of group.querySelectorAll(".toc-section")) {
            item.hidden = !all && !item.dataset.search.includes(q);
            found ||= !item.hidden;
          }
          group.hidden = !found;
          group.classList.toggle("expanded", !!q && found);
          group.querySelector(".chapter-expand").setAttribute("aria-expanded", String(!!q && found));
          if (found) matches++;
        }
        empty.hidden = !!matches;
        container.scrollTop = 0;
      };
      search.onkeydown = e => {
        if (e.key === "Enter" && search.value.trim()) {
          const group = container.querySelector(".toc-chapter:not([hidden])");
          const match = group?.dataset.search.includes(normal(search.value)) ?
            group.querySelector(".toc-chapter-title") : group?.querySelector(".toc-section:not([hidden])");
          match?.click();
        }
      };
    }

    function update() {
      const index = config.currentPage;
      const page = printed(index);
      const key = index === last ? "back" : blank(index) ? printed(index) : label(index);
      const hash = "#page=" + key;
      if (location.hash !== hash) {
        try { history.replaceState(null, "", hash); }
        catch { /* Some local file viewers restrict history access. */ }
      }
      let selected;
      for (const el of container.querySelectorAll("[data-start]")) {
        const active = page >= +el.dataset.start && page <= +el.dataset.end;
        el.classList.toggle("active", active);
        if (active) selected = el;
      }
      const where = index < offset ? ["Front cover", "Publication details", "Contents · 1 of 3", "Contents · 2 of 3", "Contents · 3 of 3", "Preface"][index]
        : index === last ? "Back cover" : blank(index) ? "Inside back cover"
        : [page >= answers.start ? "Answers" : "", selected?.querySelector("span")?.textContent, "p. " + page].filter(Boolean).join(" · ");
      if (direct) document.title = upper + " · " + where;
      else get("tt-location").textContent = index === 0 ? chapters.length - 1 + " chapters · " + (last - offset) + " numbered pages" : where;
      pageImage.alt = ready() ? upper + " · " + where : upper + " cover";
      get("current-page")?.setAttribute("title", "Go to printed page");
    }

    // The owner-only build has full, numbered WebP pages, just like AM1.
    // Nothing to import, store or ask the reader to choose.
    if (direct) {
      function open() {
        if (config.currentPage !== 0 || innerWidth < 920) toggleTOC(false);
        window.addEventListener("hashchange", () => go(fromHash()));
      }
      return {render, update, fromHash, sidebar, source, ready, label, open};
    }

    const openPanel = document.createElement("section");
    openPanel.id = "tt-open";
    openPanel.setAttribute("aria-label", "Open your copy");
    openPanel.innerHTML = `
      <div class="tt-start">
        <img src="cover.webp" alt="Text &amp; Tests ${number}, Higher Level Maths">
        <div class="tt-info">
          <div class="tt-level">Leaving Certificate · Higher Level</div>
          <h1>Text &amp; Tests ${number}</h1>
          <p id="tt-location" aria-live="polite"></p>
          <button type="button" class="tt-browse">Browse contents</button>
          <div class="tt-source">
            <p>Open <strong>TT4-TT5.zip</strong> for both books, or choose <strong>${book}hl.pdf</strong> for this one.</p>
            <input id="tt-pick" type="file" accept=".pdf,.zip" hidden>
            <button type="button" id="tt-choose">Choose ZIP or PDF</button>
            <label><input id="tt-remember" type="checkbox" checked> Remember on this device</label>
            <p class="tt-hint">Files stay in this browser. You can also drop the file here.</p>
            <p id="tt-message" role="status"></p>
          </div>
        </div>
      </div>`;
    viewer.append(openPanel);
    openPanel.querySelector(".tt-browse").onclick = () => toggleTOC(true);
    const clear = document.createElement("button");
    clear.className = "tt-remove";
    clear.textContent = "Remove " + upper + " from this browser";
    clear.hidden = true;
    sidebarElement.append(clear);
    document.body.classList.toggle("tt-closed", !ready());
    const message = get("tt-message");
    const choose = get("tt-choose");
    const picker = get("tt-pick");
    const status = text => { message.textContent = text; };
    function release() {
      urls.forEach(url => URL.revokeObjectURL(url));
      urls.clear();
      sourceFile = ranges = null;
    }
    function display(record) {
      if (record) {
        sourceFile = record.blob;
        ranges = spans(files[book], record.zip);
      }
      openPanel.hidden = ready();
      clear.hidden = local || !sourceFile;
      document.body.classList.toggle("tt-closed", !ready());
      if (ready()) {
        loadPage(config.currentPage);
        if (config.currentPage !== 0 || innerWidth < 920) toggleTOC(false);
        window.dispatchEvent(new Event("resize"));
      }
    }
    async function select(file) {
      if (!file || busy || ready()) return;
      busy = choose.disabled = true;
      status("Checking the edition…");
      try {
        const books = await identify(file);
        if (!books) {
          status("This file does not match the page index. Choose TT4-TT5.zip or the original " + book + "hl.pdf.");
          return;
        }
        if (get("tt-remember").checked) {
          try {
            await database("readwrite", store => {
              for (const [name, record] of Object.entries(books)) store.put(record, storageKey(name));
            });
          } catch {
            alert("Your browser couldn’t save the file. You can still read this book in this tab.");
          }
        }
        status("");
        display(books[book]);
      } catch {
        status("Could not read the file. Save it on this device and choose it again.");
      } finally {
        busy = choose.disabled = false;
        picker.value = "";
      }
    }
    choose.onclick = () => picker.click();
    picker.onchange = () => select(picker.files[0]);
    openPanel.ondragover = event => { event.preventDefault(); openPanel.classList.add("dragging"); };
    openPanel.ondragleave = () => openPanel.classList.remove("dragging");
    openPanel.ondrop = event => {
      event.preventDefault();
      openPanel.classList.remove("dragging");
      select(event.dataTransfer.files[0]);
    };
    clear.onclick = async () => {
      if (!confirm("Remove " + upper + " from this browser? Your original file will stay on your device.")) return;
      try {
        await database("readwrite", store => store.delete(storageKey(book)));
      } catch {
        alert("The saved copy could not be removed. Check this browser’s site storage.");
        return;
      }
      release();
      location.reload();
    };
    async function open() {
      if (local) return display();
      choose.disabled = true;
      display();
      let saved;
      try { saved = await database("readonly", store => store.get(storageKey(book))); }
      catch { get("tt-remember").checked = false; }
      if (saved && !busy && !ready()) display(saved);
      if (!busy) choose.disabled = false;
    }
    window.addEventListener("hashchange", () => go(fromHash()));
    return {render, update, fromHash, sidebar, source, ready, label, open};
  };
})();
