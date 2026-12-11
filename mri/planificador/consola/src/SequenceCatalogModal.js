// SequenceCatalogModal.js — Add Pulse Sequences modal with vendor equivalents, standard protocols & personal library
import { SEQUENCE_CATALOG, STANDARD_PROTOCOLS } from '../../../../rm/src/sim/synth/MRISequenceCatalog.js';

export class SequenceCatalogModal {
  constructor(rootEl, store) {
    this.root = rootEl;
    this.store = store;
    this.activeTab = 'sequences';
    this.selectedId = SEQUENCE_CATALOG[0].id;
    this.selectedProtoId = STANDARD_PROTOCOLS[0].id;
    this.selectedLibId = null;

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  open() {
    this.root.classList.remove('hidden');
    this.render();
  }

  close() {
    this.root.classList.add('hidden');
  }

  render() {
    const lib = this.store.state.personalLibrary || [];
    if (!this.selectedLibId && lib.length > 0) this.selectedLibId = lib[0].id;

    this.root.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3 id="catalogModalTitle">Añadir secuencias de pulso</h3>
          <button type="button" class="btn-action" id="btnCloseCatalog">✕</button>
        </div>

        <div class="modal-tabs">
          <button type="button" class="tab-btn${this.activeTab === 'sequences' ? ' active' : ''}" data-mtab="sequences">Secuencias estándar</button>
          <button type="button" class="tab-btn${this.activeTab === 'protocols' ? ' active' : ''}" data-mtab="protocols">Protocolos estándar</button>
          <button type="button" class="tab-btn${this.activeTab === 'personal' ? ' active' : ''}" data-mtab="personal">Biblioteca personal (${lib.length})</button>
        </div>

        <div class="modal-split">
          <div class="catalog-list" id="catList"></div>
          <div class="catalog-detail" id="catDetail"></div>
        </div>
      </div>
    `;

    this.root.querySelector('#btnCloseCatalog')?.addEventListener('click', () => this.close());
    this.root.querySelectorAll('[data-mtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.mtab;
        this.render();
      });
    });

    const listEl = this.root.querySelector('#catList');
    const detailEl = this.root.querySelector('#catDetail');

    if (this.activeTab === 'sequences') {
      for (const seq of SEQUENCE_CATALOG) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `catalog-item${seq.id === this.selectedId ? ' active' : ''}`;
        btn.innerHTML = `<span>${seq.name}</span><span style="opacity:0.65;">+</span>`;
        btn.addEventListener('click', () => {
          this.selectedId = seq.id;
          this.render();
        });
        listEl.appendChild(btn);
      }

      const sel = SEQUENCE_CATALOG.find((s) => s.id === this.selectedId) || SEQUENCE_CATALOG[0];
      detailEl.innerHTML = `
        <div class="catalog-detail-head">
          <h4>${sel.name}</h4>
          <button type="button" class="btn-action primary" id="btnAddThisSeq">+ Añadir</button>
        </div>
        <p class="catalog-desc">${sel.description}</p>
        <div>
          <div style="font-size:12px;font-weight:600;color:#cbd5e1;margin-bottom:8px;">Equivalencias por fabricante:</div>
          <table class="vendors-table">
            <thead>
              <tr>
                <th>Siemens</th>
                <th>GE</th>
                <th>Philips</th>
                <th>Canon</th>
                <th>Fujifilm</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${sel.vendors.siemens}</td>
                <td>${sel.vendors.ge}</td>
                <td>${sel.vendors.philips}</td>
                <td>${sel.vendors.canon}</td>
                <td>${sel.vendors.fujifilm}</td>
              </tr>
            </tbody>
          </table>
        </div>
      `;

      detailEl.querySelector('#btnAddThisSeq')?.addEventListener('click', () => {
        this.store.addSequence(sel.id);
        this.close();
      });
    } else if (this.activeTab === 'protocols') {
      for (const proto of STANDARD_PROTOCOLS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `catalog-item${proto.id === this.selectedProtoId ? ' active' : ''}`;
        btn.innerHTML = `<span>${proto.name}</span>`;
        btn.addEventListener('click', () => {
          this.selectedProtoId = proto.id;
          this.render();
        });
        listEl.appendChild(btn);
      }

      const sel = STANDARD_PROTOCOLS.find((p) => p.id === this.selectedProtoId) || STANDARD_PROTOCOLS[0];
      detailEl.innerHTML = `
        <div class="catalog-detail-head">
          <h4>${sel.name}</h4>
          <button type="button" class="btn-action primary" id="btnAddProto">+ Cargar protocolo</button>
        </div>
        <p class="catalog-desc">${sel.description}</p>
      `;

      detailEl.querySelector('#btnAddProto')?.addEventListener('click', () => {
        this.store.addProtocol(sel.id);
        this.close();
      });
    } else {
      if (lib.length === 0) {
        listEl.innerHTML = `<div style="padding:14px;color:#94a3b8;font-size:12px;">No hay secuencias guardadas aún.</div>`;
        detailEl.innerHTML = `<p class="catalog-desc">Edita cualquier secuencia y pulsa <strong>★ Guardar preset</strong> en el inspector para guardarla aquí.</p>`;
        return;
      }

      for (const item of lib) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `catalog-item${item.id === this.selectedLibId ? ' active' : ''}`;
        btn.innerHTML = `<span>${item.name}</span>`;
        btn.addEventListener('click', () => {
          this.selectedLibId = item.id;
          this.render();
        });
        listEl.appendChild(btn);
      }

      const sel = lib.find((x) => x.id === this.selectedLibId) || lib[0];
      detailEl.innerHTML = `
        <div class="catalog-detail-head">
          <h4>${sel.name}</h4>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn-action" id="btnDelLib">Eliminar</button>
            <button type="button" class="btn-action primary" id="btnAddLib">+ Añadir</button>
          </div>
        </div>
        <p class="catalog-desc">
          Familia: <strong>${sel.protocol.family}</strong> · TR/TE: ${sel.protocol.tr}/${sel.protocol.te} ms · Matriz: ${sel.protocol.matrixRead}×${sel.protocol.matrixPhase} · Cortes: ${sel.prescription.slices}
        </p>
      `;

      detailEl.querySelector('#btnAddLib')?.addEventListener('click', () => {
        this.store.addSequence(sel.familyId, {
          name: sel.name,
          protocol: sel.protocol,
          prescription: sel.prescription,
        });
        this.close();
      });
      detailEl.querySelector('#btnDelLib')?.addEventListener('click', () => {
        this.store.removeFromPersonalLibrary(sel.id);
        this.selectedLibId = null;
        this.render();
      });
    }
  }
}
