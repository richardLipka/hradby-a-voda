/** Kostra herní stránky, společná klasické hře i městu na křivé síti: lišta, nástroje, nastavení, panely vpravo a dialog. */
export function buildPage(view: 'canvas' | 'main'): void {
  // Pevný text ze souboru, nic od hráče.
  document.body.insertAdjacentHTML('afterbegin', `
    <${view} id="view"></${view}>
    <header id="top" class="panel">
      <span class="seg">
        <a id="home" href="./index.html" title="Zpět na úvodní stránku" aria-label="Zpět na úvodní stránku">⌂</a>
        <select id="map" aria-label="Mapa" title="Vybrat mapu"></select>
        <button id="about" title="O téhle mapě" aria-label="O téhle mapě">ℹ</button>
        <button id="reset" title="Začít mapu od začátku (R)">⟲ Od začátku</button>
      </span>
      <span class="seg" role="group" aria-label="Kroky zpět a znovu">
        <button id="undo" title="Vrátit poslední změnu (Ctrl + Z)" disabled>↶ Zpět</button>
        <button id="redo" title="Udělat vrácenou změnu znovu (Ctrl + Y nebo Ctrl + Shift + Z)" disabled>↷ Znovu</button>
      </span>
      <span class="seg supply">
        <span id="stock"></span>
        <label class="switch" title="Stavby a přestavby nic nestojí"><input id="free" type="checkbox" /> Stavět zdarma</label>
      </span>
      <span id="speed" class="seg" role="group" aria-label="Rychlost"></span>
      <span class="seg">
        <button id="walk" title="Projít se po mapě z pohledu očí (V)">🚶 Projít se</button>
        <button id="save" title="Uložit do prohlížeče nebo do souboru (Ctrl + S)">💾 Uložit</button>
        <button id="load" title="Načíst uložené nebo otevřít soubor (Ctrl + O)">📂 Načíst</button>
        <button id="help" title="Ovládání a rady" aria-label="Ovládání a rady">?</button>
      </span>
    </header>
    <nav id="tools" class="panel" aria-label="Nástroje"></nav>
    <section id="options" class="panel" aria-label="Nastavení nástroje"></section>
    <div id="right">
      <details id="krivost" class="panel" hidden><summary>Křivost mapy</summary><div id="krivostBox" class="sidebox"></div></details>
      <details id="mapa" class="panel"><summary>Mapa</summary><div id="mapaBox" class="sidebox"></div></details>
      <details id="layout" class="panel"><summary>Rozvržení města</summary><div id="layoutBox" class="sidebox"></div></details>
      <details id="sky" class="panel" open><summary>Počasí <span id="skyNow"></span></summary><div id="weather"></div></details>
      <details id="water" class="panel"><summary>Voda <span id="waterNow"></span></summary></details>
    </div>
    <div id="hint" class="panel"><span id="hintText"></span><button id="hintClose" title="Zavřít" aria-label="Zavřít popis mapy">✕</button></div>
    <div id="cross" hidden></div>
    <div id="walkbar" class="panel" hidden></div>
    <div id="toasts" aria-live="polite"></div>
    <dialog id="dialog"></dialog>`);
}
