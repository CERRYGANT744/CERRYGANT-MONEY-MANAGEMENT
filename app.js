import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore, collection, addDoc, onSnapshot, doc, deleteDoc, setDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDkHFWAQ_iuHsmyXv6GQiBaDD7caNditis",
  authDomain: "cerrygant-money-management.firebaseapp.com",
  projectId: "cerrygant-money-management",
  storageBucket: "cerrygant-money-management.firebasestorage.app",
  messagingSenderId: "847213534076",
  appId: "1:847213534076:web:2798d1d24d55ef6365a2f9",
  measurementId: "G-LQ4K5H2HVR"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const DEFAULT_PIN = "018730";
let allEntries = []; 
let productCatalog = [];
let dateNotes = {}; 
let selectedSearchDate = ''; 
let selectedDueCustomerQuery = '';
let selectedReportMonthKey = ''; // YYYY-MM format (defaults to previous completed month)
let currentCart = []; 

function setAutoDateTime() {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    const dtInput = document.getElementById('entryDateTime');
    if(dtInput) {
        dtInput.value = now.toISOString().slice(0, 16);
    }
}

// Returns YYYY-MM for the previous completed calendar month
// e.g. In October -> returns September; in November -> returns October; in January -> returns previous year's December
function getPreviousCompletedMonthKey() {
    const now = new Date();
    let year = now.getFullYear();
    let month = now.getMonth(); // 0-indexed: Jan=0, Oct=9, Nov=10, Dec=11
    if (month === 0) {
        year -= 1;
        month = 12;
    }
    return `${year}-${String(month).padStart(2, '0')}`;
}

function formatMonthKeyLabel(monthKey) {
    if (!monthKey || !monthKey.includes('-')) return monthKey;
    const [y, m] = monthKey.split('-').map(Number);
    const d = new Date(y, m - 1, 1);
    return d.toLocaleDateString('bn-BD', { year: 'numeric', month: 'long' });
}

// =========================================================================
// AUTO COMPLETED MONTHLY SALES REPORT & PDF DOWNLOAD
// =========================================================================
function renderMonthlySalesSummary() {
    const headingEl = document.getElementById('monthlySummaryHeading');
    const selectorEl = document.getElementById('monthlyReportSelector');
    const bodyEl = document.getElementById('monthlySummaryBody');
    if (!bodyEl || !selectorEl) return;

    const prevCompletedKey = getPreviousCompletedMonthKey();
    if (!selectedReportMonthKey) {
        selectedReportMonthKey = prevCompletedKey;
    }

    // Collect all unique YYYY-MM keys from entries + always include previous completed month & current month
    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthSet = new Set([prevCompletedKey, currentMonthKey]);
    allEntries.forEach(entry => {
        if (entry.dateTime && entry.dateTime.length >= 7) {
            monthSet.add(entry.dateTime.slice(0, 7));
        }
    });

    const sortedMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
    selectorEl.innerHTML = sortedMonths.map(mKey => {
        const label = formatMonthKeyLabel(mKey);
        const tag = mKey === prevCompletedKey ? ' (গত পূর্ণ মাস)' : (mKey === currentMonthKey ? ' (চলতি মাস)' : '');
        return `<option value="${mKey}" ${mKey === selectedReportMonthKey ? 'selected' : ''}>${label}${tag}</option>`;
    }).join('');

    const activeLabel = formatMonthKeyLabel(selectedReportMonthKey);
    if (headingEl) {
        headingEl.innerText = selectedReportMonthKey === prevCompletedKey
            ? `${activeLabel}-এর পূর্ণ বিক্রয় রিপোর্ট`
            : `${activeLabel}-এর বিক্রয় রিপোর্ট`;
    }

    const monthEntries = allEntries.filter(e => e.dateTime && e.dateTime.startsWith(selectedReportMonthKey));

    const totalMonthSell = monthEntries.reduce((sum, e) => sum + Number(e.sellPrice || 0), 0);
    const totalMonthCost = monthEntries.reduce((sum, e) => sum + Number(e.costPrice || 0), 0);
    const totalMonthProfit = monthEntries.reduce((sum, e) => sum + Number(e.profit || 0), 0);
    const totalMonthDue = monthEntries.reduce((sum, e) => sum + Number(e.dueAmount || 0), 0);

    let totalMonthPieces = 0;
    monthEntries.forEach(e => {
        if (Array.isArray(e.items) && e.items.length > 0) {
            e.items.forEach(i => { totalMonthPieces += Number(i.quantity || 1); });
        } else {
            totalMonthPieces += 1;
        }
    });

    if (monthEntries.length === 0) {
        bodyEl.innerHTML = `
            <div class="bg-slate-900/80 border border-slate-700 rounded-xl p-3 text-center text-xs text-slate-400">
                <b>${activeLabel}</b> মাসে কোনো বিক্রয় এন্ট্রি পাওয়া যায়নি।
            </div>
        `;
        return;
    }

    bodyEl.innerHTML = `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-900/90 border border-slate-700 rounded-xl p-2.5 text-center">
            <div>
                <span class="text-[10px] text-slate-400 block">মোট সেলস</span>
                <span class="text-sm font-extrabold text-slate-100">৳${totalMonthSell.toLocaleString('en-IN')}</span>
            </div>
            <div>
                <span class="text-[10px] text-slate-400 block">মোট লাভ</span>
                <span class="text-sm font-extrabold ${totalMonthProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}">৳${totalMonthProfit.toLocaleString('en-IN')}</span>
            </div>
            <div>
                <span class="text-[10px] text-slate-400 block">মোট বাকি</span>
                <span class="text-sm font-extrabold text-amber-400">৳${totalMonthDue.toLocaleString('en-IN')}</span>
            </div>
            <div>
                <span class="text-[10px] text-slate-400 block">বিক্রিত পিস</span>
                <span class="text-sm font-extrabold text-indigo-400">${totalMonthPieces} পিস (${monthEntries.length} দিন/এন্ট্রি)</span>
            </div>
        </div>
        <div class="text-[11px] text-slate-400 flex justify-between px-1">
            <span>মোট ক্রয় মূল্য: <b class="text-slate-300">৳${totalMonthCost.toLocaleString('en-IN')}</b></span>
            <span>ক্যাশ আদায়: <b class="text-emerald-400">৳${Math.max(0, totalMonthSell - totalMonthDue).toLocaleString('en-IN')}</b></span>
        </div>
    `;
}

window.onMonthlySelectorChange = function(monthKey) {
    selectedReportMonthKey = monthKey;
    renderMonthlySalesSummary();
};

window.downloadMonthlyReportPDF = function() {
    const monthKey = selectedReportMonthKey || getPreviousCompletedMonthKey();
    const monthLabel = formatMonthKeyLabel(monthKey);
    const monthEntries = allEntries
        .filter(e => e.dateTime && e.dateTime.startsWith(monthKey))
        .sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));

    if (monthEntries.length === 0) {
        alert(`${monthLabel} মাসে কোনো বিক্রয় তথ্য নেই, তাই PDF তৈরি করা যাচ্ছে না।`);
        return;
    }

    const totalSell = monthEntries.reduce((s, e) => s + Number(e.sellPrice || 0), 0);
    const totalCost = monthEntries.reduce((s, e) => s + Number(e.costPrice || 0), 0);
    const totalProfit = monthEntries.reduce((s, e) => s + Number(e.profit || 0), 0);
    const totalDue = monthEntries.reduce((s, e) => s + Number(e.dueAmount || 0), 0);

    let totalPieces = 0;
    monthEntries.forEach(e => {
        if (Array.isArray(e.items) && e.items.length > 0) {
            e.items.forEach(i => { totalPieces += Number(i.quantity || 1); });
        } else {
            totalPieces += 1;
        }
    });

    const rowsHtml = monthEntries.map((item, idx) => {
        const dStr = new Date(item.dateTime).toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' });
        return `
            <tr style="border-bottom: 1px solid #cbd5e1;">
                <td style="padding: 6px; font-size: 11px;">${idx + 1}</td>
                <td style="padding: 6px; font-size: 11px;">${dStr}</td>
                <td style="padding: 6px; font-size: 11px;">${item.customerName || 'General'}</td>
                <td style="padding: 6px; font-size: 11px;">${item.productName || ''}</td>
                <td style="padding: 6px; font-size: 11px; text-align: right;">৳${Number(item.costPrice || 0).toLocaleString('en-IN')}</td>
                <td style="padding: 6px; font-size: 11px; text-align: right;">৳${Number(item.sellPrice || 0).toLocaleString('en-IN')}</td>
                <td style="padding: 6px; font-size: 11px; text-align: right;">৳${Number(item.dueAmount || 0).toLocaleString('en-IN')}</td>
                <td style="padding: 6px; font-size: 11px; text-align: right; font-weight: bold;">৳${Number(item.profit || 0).toLocaleString('en-IN')}</td>
            </tr>
        `;
    }).join('');

    const reportContainer = document.createElement('div');
    reportContainer.style.padding = '20px';
    reportContainer.style.fontFamily = 'sans-serif';
    reportContainer.style.color = '#0f172a';
    reportContainer.style.background = '#ffffff';

    reportContainer.innerHTML = `
        <div style="border-bottom: 2px solid #4f46e5; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center;">
            <div>
                <h1 style="margin: 0; font-size: 20px; color: #312e81;">CERRYGANT - মাসিক বিক্রয় রিপোর্ট</h1>
                <p style="margin: 4px 0 0; font-size: 13px; color: #475569;">মাস: <b>${monthLabel}</b> (${monthKey})</p>
            </div>
            <div style="text-align: right; font-size: 11px; color: #64748b;">
                তৈরির তারিখ: ${new Date().toLocaleDateString('bn-BD')}
            </div>
        </div>

        <div style="display: flex; gap: 10px; margin-bottom: 16px;">
            <div style="flex: 1; background: #f1f5f9; padding: 10px; border-radius: 8px; border: 1px solid #cbd5e1;">
                <div style="font-size: 10px; color: #475569;">মোট সেলস</div>
                <div style="font-size: 15px; font-weight: bold;">৳${totalSell.toLocaleString('en-IN')}</div>
            </div>
            <div style="flex: 1; background: #f1f5f9; padding: 10px; border-radius: 8px; border: 1px solid #cbd5e1;">
                <div style="font-size: 10px; color: #475569;">মোট ক্রয় মূল্য</div>
                <div style="font-size: 15px; font-weight: bold;">৳${totalCost.toLocaleString('en-IN')}</div>
            </div>
            <div style="flex: 1; background: #ecfdf5; padding: 10px; border-radius: 8px; border: 1px solid #6ee7b7;">
                <div style="font-size: 10px; color: #065f46;">মোট নিট লাভ</div>
                <div style="font-size: 15px; font-weight: bold; color: #047857;">৳${totalProfit.toLocaleString('en-IN')}</div>
            </div>
            <div style="flex: 1; background: #fffbeb; padding: 10px; border-radius: 8px; border: 1px solid #fcd34d;">
                <div style="font-size: 10px; color: #92400e;">মোট বাকি / পিস</div>
                <div style="font-size: 14px; font-weight: bold; color: #b45309;">৳${totalDue.toLocaleString('en-IN')} (${totalPieces}টি)</div>
            </div>
        </div>

        <table style="width: 100%; border-collapse: collapse; text-align: left;">
            <thead>
                <tr style="background: #1e293b; color: #ffffff; font-size: 11px;">
                    <th style="padding: 7px;">#</th>
                    <th style="padding: 7px;">তারিখ</th>
                    <th style="padding: 7px;">কাস্টমার</th>
                    <th style="padding: 7px;">প্রোডাক্ট বিবরণ</th>
                    <th style="padding: 7px; text-align: right;">ক্রয়</th>
                    <th style="padding: 7px; text-align: right;">বিক্রয়</th>
                    <th style="padding: 7px; text-align: right;">বাকি</th>
                    <th style="padding: 7px; text-align: right;">লাভ</th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table>
    `;

    const fileName = `CERRYGANT_Monthly_Report_${monthKey}.pdf`;

    if (typeof html2pdf !== 'undefined') {
        const opt = {
            margin: 8,
            filename: fileName,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { scale: 2 },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };
        html2pdf().set(opt).from(reportContainer).save();
    } else {
        // Fallback print-to-PDF window if offline
        const printWin = window.open('', '_blank');
        if (printWin) {
            printWin.document.write(`<html><head><title>${fileName}</title></head><body>${reportContainer.innerHTML}</body></html>`);
            printWin.document.close();
            printWin.focus();
            printWin.print();
        }
    }
};

// =========================================================================
// LIVE PRODUCT CATALOG & SIZE STOCK (Firestore: cerrygant_products)
// =========================================================================
window.openProductCatalogModal = function() {
    resetCatalogForm();
    renderCatalogManagerList();
    document.getElementById('productCatalogModal').classList.remove('hidden');
};

window.closeProductCatalogModal = function() {
    resetCatalogForm();
    document.getElementById('productCatalogModal').classList.add('hidden');
};

window.addCatalogSizeRow = function(sizeVal = '', qtyVal = '') {
    const container = document.getElementById('catalogSizesContainer');
    if (!container) return;

    const row = document.createElement('div');
    row.className = 'catalog-size-row flex items-center gap-1.5';
    row.innerHTML = `
        <input type="text" placeholder="সাইজ (যেমন: M, L, XL)" value="${sizeVal}"
            class="cat-size-input w-1/2 bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-indigo-500">
        <input type="number" min="0" placeholder="পরিমাণ (Qty)" value="${qtyVal}"
            class="cat-qty-input w-1/2 bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs text-emerald-400 font-semibold focus:outline-none focus:border-indigo-500">
        <button type="button" onclick="this.parentElement.remove()" class="text-red-400 hover:text-red-300 px-1 text-xs">✕</button>
    `;
    container.appendChild(row);
};

window.resetCatalogForm = function() {
    document.getElementById('catalogEditId').value = '';
    document.getElementById('catalogProductName').value = '';
    document.getElementById('catalogCostPrice').value = '';
    document.getElementById('catalogSubmitBtn').innerText = '+ প্রোডাক্ট ও স্টক সেভ করুন';
    document.getElementById('catalogCancelEditBtn').classList.add('hidden');

    const container = document.getElementById('catalogSizesContainer');
    if (container) {
        container.innerHTML = '';
        addCatalogSizeRow('M', '');
        addCatalogSizeRow('L', '');
        addCatalogSizeRow('XL', '');
    }
};

window.startEditCatalogProduct = function(id) {
    const prod = productCatalog.find(p => p.id === id);
    if (!prod) return;
    document.getElementById('catalogEditId').value = prod.id;
    document.getElementById('catalogProductName').value = prod.name;
    document.getElementById('catalogCostPrice').value = prod.costPrice;
    document.getElementById('catalogSubmitBtn').innerText = 'আপডেট সেভ করুন';
    document.getElementById('catalogCancelEditBtn').classList.remove('hidden');

    const container = document.getElementById('catalogSizesContainer');
    if (container) {
        container.innerHTML = '';
        if (Array.isArray(prod.sizes) && prod.sizes.length > 0) {
            prod.sizes.forEach(s => addCatalogSizeRow(s.size, s.qty));
        } else {
            addCatalogSizeRow('Free Size', prod.stockQty || 0);
        }
    }
};

window.saveCatalogProduct = async function(e) {
    e.preventDefault();
    const editId = document.getElementById('catalogEditId').value;
    const name = document.getElementById('catalogProductName').value.trim();
    const costPrice = parseFloat(document.getElementById('catalogCostPrice').value) || 0;

    if (!name) {
        alert("দয়া করে প্রোডাক্টের নাম লিখুন!");
        return;
    }

    const sizeRows = document.querySelectorAll('#catalogSizesContainer .catalog-size-row');
    const sizes = [];
    sizeRows.forEach(row => {
        const sizeName = row.querySelector('.cat-size-input').value.trim();
        const qtyRaw = row.querySelector('.cat-qty-input').value;
        if (sizeName !== '' || qtyRaw !== '') {
            sizes.push({
                size: sizeName || 'Free Size',
                qty: Math.max(0, parseInt(qtyRaw) || 0)
            });
        }
    });

    const totalStock = sizes.reduce((sum, item) => sum + item.qty, 0);

    try {
        if (editId) {
            await updateDoc(doc(db, "cerrygant_products", editId), {
                name,
                costPrice,
                sizes,
                stockQty: totalStock,
                updatedAt: new Date()
            });
            alert("প্রোডাক্ট, দাম ও স্টক আপডেট হয়েছে!");
        } else {
            await addDoc(collection(db, "cerrygant_products"), {
                name,
                costPrice,
                sizes,
                stockQty: totalStock,
                createdAt: new Date()
            });
            alert("নতুন প্রোডাক্ট ও স্টক লিস্টে যোগ হয়েছে!");
        }
        resetCatalogForm();
    } catch (err) {
        alert("সেভ করতে সমস্যা হয়েছে: " + err.message);
    }
};

window.deleteCatalogProduct = async function(id) {
    if (!confirm("এই প্রোডাক্টটি লিস্ট থেকে মুছে ফেলতে চান?")) return;
    try {
        await deleteDoc(doc(db, "cerrygant_products", id));
    } catch (err) {
        alert("ডিলিট করতে সমস্যা হয়েছে: " + err.message);
    }
};

function renderCatalogManagerList() {
    const container = document.getElementById('catalogListContainer');
    if (!container) return;

    if (productCatalog.length === 0) {
        container.innerHTML = `<div class="text-center py-6 text-slate-500 text-xs">কোনো প্রোডাক্ট সেভ করা নেই। উপরে নাম, কেনা দাম ও সাইজ-স্টক লিখে যোগ করুন।</div>`;
        return;
    }

    container.innerHTML = productCatalog.map(prod => {
        const sizesArr = Array.isArray(prod.sizes) ? prod.sizes : [];
        const totalStock = sizesArr.length > 0
            ? sizesArr.reduce((sum, s) => sum + Number(s.qty || 0), 0)
            : Number(prod.stockQty || 0);

        const sizeBadges = sizesArr.length > 0
            ? sizesArr.map(s => `<span class="inline-block bg-slate-900 border border-slate-700 px-1.5 py-0.5 rounded text-[10px] ${Number(s.qty) > 0 ? 'text-indigo-300' : 'text-red-400'}">${s.size}: <b>${s.qty}</b></span>`).join(' ')
            : `<span class="text-[10px] text-slate-400">মোট স্টক: ${totalStock} টি</span>`;

        return `
            <div class="bg-slate-800/90 border border-slate-700 rounded-xl p-2.5 flex justify-between items-start gap-2 text-xs">
                <div class="space-y-1">
                    <div class="font-bold text-slate-100">${prod.name} <span class="text-[11px] font-semibold ${totalStock > 0 ? 'text-emerald-400' : 'text-red-400'}">(মোট: ${totalStock} পিস)</span></div>
                    <div class="text-emerald-400 font-semibold">কেনা দাম: ৳${Number(prod.costPrice).toLocaleString('en-IN')}</div>
                    <div class="flex flex-wrap gap-1 pt-0.5">${sizeBadges}</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" onclick="startEditCatalogProduct('${prod.id}')" class="bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 px-2.5 py-1 rounded-lg hover:bg-indigo-600/30">
                        এডিট
                    </button>
                    <button type="button" onclick="deleteCatalogProduct('${prod.id}')" class="bg-red-500/15 text-red-400 border border-red-500/30 px-2 py-1 rounded-lg hover:bg-red-500/25">
                        🗑️
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

// =========================================================================
// PRODUCT QUICK-SELECT DROPDOWN (+4pt LARGER FONT & SIZE STOCK DISPLAY)
// =========================================================================
window.onCartProductNameInput = function(val) {
    const matchedProd = productCatalog.find(p => (p.name || '').trim().toLowerCase() === val.trim().toLowerCase());
    if (matchedProd) {
        document.getElementById('selectedCatalogId').value = matchedProd.id;
        document.getElementById('cartCostPrice').value = matchedProd.costPrice;
        populateSizeDropdownForProduct(matchedProd);
    } else {
        document.getElementById('selectedCatalogId').value = '';
        resetSizeDropdownAndBanner();
    }
    showProductSuggestions(val);
};

window.showProductSuggestions = function(filterText = "") {
    const dropdown = document.getElementById('productSuggestions');
    if (!dropdown) return;

    const query = filterText.trim().toLowerCase();
    const matches = productCatalog.filter(p => (p.name || '').toLowerCase().includes(query));

    if (matches.length === 0) {
        dropdown.classList.add('hidden');
        return;
    }

    dropdown.innerHTML = matches.map(item => {
        const sizesArr = Array.isArray(item.sizes) ? item.sizes : [];
        const totalStock = sizesArr.length > 0
            ? sizesArr.reduce((sum, s) => sum + Number(s.qty || 0), 0)
            : Number(item.stockQty || 0);
        const sizeSummary = sizesArr.length > 0
            ? sizesArr.map(s => `${s.size}(${s.qty})`).join(', ')
            : `স্টক: ${totalStock}টি`;

        return `
            <button type="button" onmousedown="selectCatalogProductById('${item.id}')"
                class="w-full text-left px-3.5 py-2.5 flex flex-col gap-0.5 hover:bg-indigo-600/30 text-slate-100 border-b border-slate-800 last:border-b-0 transition">
                <div class="flex justify-between items-center w-full auto-price-large-font">
                    <span class="font-bold text-slate-100">${item.name}</span>
                    <span class="text-emerald-400 font-extrabold">৳${Number(item.costPrice) || 0}</span>
                </div>
                <div class="text-xs text-indigo-300 font-medium">
                    অবশিষ্ট স্টক: <span class="${totalStock > 0 ? 'text-amber-300 font-bold' : 'text-red-400 font-bold'}">${totalStock} পিস</span> ${sizesArr.length > 0 ? `• সাইজ: ${sizeSummary}` : ''}
                </div>
            </button>
        `;
    }).join('');

    dropdown.classList.remove('hidden');
};

window.selectCatalogProductById = function(id) {
    const prod = productCatalog.find(p => p.id === id);
    if (!prod) return;

    const nameInput = document.getElementById('cartProductName');
    const costInput = document.getElementById('cartCostPrice');
    const idInput = document.getElementById('selectedCatalogId');
    const dropdown = document.getElementById('productSuggestions');

    if (idInput) idInput.value = prod.id;
    if (nameInput) nameInput.value = prod.name;
    if (costInput) costInput.value = Number(prod.costPrice) || 0;
    if (dropdown) dropdown.classList.add('hidden');

    populateSizeDropdownForProduct(prod);
};

function populateSizeDropdownForProduct(prod) {
    const sizeSelect = document.getElementById('cartProductSize');
    const banner = document.getElementById('liveStockBanner');
    if (!sizeSelect || !banner) return;

    const sizesArr = Array.isArray(prod.sizes) ? prod.sizes : [];
    const totalStock = sizesArr.length > 0
        ? sizesArr.reduce((sum, s) => sum + Number(s.qty || 0), 0)
        : Number(prod.stockQty || 0);

    sizeSelect.innerHTML = '';
    if (sizesArr.length > 0) {
        sizesArr.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.size;
            opt.textContent = `${s.size} (${s.qty} পিস আছে)`;
            sizeSelect.appendChild(opt);
        });
        const firstAvailable = sizesArr.find(s => Number(s.qty) > 0);
        if (firstAvailable) sizeSelect.value = firstAvailable.size;
    } else {
        const opt = document.createElement('option');
        opt.value = 'Free Size';
        opt.textContent = `Free Size (${totalStock} পিস আছে)`;
        sizeSelect.appendChild(opt);
    }

    const badges = sizesArr.length > 0
        ? sizesArr.map(s => `<span class="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 ${Number(s.qty) > 0 ? 'text-emerald-400' : 'text-red-400'}">${s.size}: <b>${s.qty}</b></span>`).join(' ')
        : `<span class="text-emerald-400 font-bold">${totalStock} পিস</span>`;

    banner.innerHTML = `
        <div>মোট স্টক আছে: <span class="font-bold ${totalStock > 0 ? 'text-emerald-400' : 'text-red-400'}">${totalStock} পিস</span></div>
        <div class="flex flex-wrap gap-1">${badges}</div>
    `;
    banner.classList.remove('hidden');
}

window.updateLiveStockForSelectedSize = function() {
    const catalogId = document.getElementById('selectedCatalogId').value;
    const selectedSize = document.getElementById('cartProductSize').value;
    const prod = productCatalog.find(p => p.id === catalogId);
    const banner = document.getElementById('liveStockBanner');
    if (!prod || !banner) return;

    const sizesArr = Array.isArray(prod.sizes) ? prod.sizes : [];
    const sizeObj = sizesArr.find(s => s.size === selectedSize);
    const totalStock = sizesArr.length > 0
        ? sizesArr.reduce((sum, s) => sum + Number(s.qty || 0), 0)
        : Number(prod.stockQty || 0);

    const specificQty = sizeObj ? Number(sizeObj.qty || 0) : totalStock;
    banner.innerHTML = `
        <div>সাইজ <b class="text-indigo-300">${selectedSize || 'Standard'}</b> স্টকে আছে: <b class="${specificQty > 0 ? 'text-emerald-400' : 'text-red-400'}">${specificQty} পিস</b></div>
        <div class="text-slate-400">মোট স্টক: <b class="text-slate-200">${totalStock} পিস</b></div>
    `;
};

function resetSizeDropdownAndBanner() {
    const sizeSelect = document.getElementById('cartProductSize');
    const banner = document.getElementById('liveStockBanner');
    if (sizeSelect) {
        sizeSelect.innerHTML = `<option value="">সাইজ সিলেক্ট করুন (ঐচ্ছিক)</option>
            <option value="S">S</option>
            <option value="M">M</option>
            <option value="L">L</option>
            <option value="XL">XL</option>
            <option value="XXL">XXL</option>`;
    }
    if (banner) {
        banner.classList.add('hidden');
        banner.innerHTML = '';
    }
}

window.hideProductSuggestionsDelayed = function() {
    setTimeout(() => {
        const dropdown = document.getElementById('productSuggestions');
        if (dropdown) dropdown.classList.add('hidden');
    }, 180);
};

// =========================================================================
// GLOBAL PRODUCT SEARCH & ANALYTICS ACROSS ALL DATES
// =========================================================================
window.handleGlobalProductSearch = function(queryText) {
    const resultBox = document.getElementById('globalProductSearchResult');
    const clearBtn = document.getElementById('clearProductSearchBtn');
    if (!resultBox) return;

    const query = (queryText || '').trim().toLowerCase();
    if (!query) {
        resultBox.classList.add('hidden');
        resultBox.innerHTML = '';
        if (clearBtn) clearBtn.classList.add('hidden');
        return;
    }

    if (clearBtn) clearBtn.classList.remove('hidden');

    let totalSoldPieces = 0;
    let totalSoldAmount = 0;
    let totalCostAmount = 0;
    let matchedRows = [];

    allEntries.forEach(entry => {
        const dateFormatted = entry.dateTime
            ? new Date(entry.dateTime).toLocaleDateString('bn-BD', { year: 'numeric', month: 'short', day: 'numeric' })
            : 'তারিখ নেই';

        if (Array.isArray(entry.items) && entry.items.length > 0) {
            entry.items.forEach(item => {
                const itemName = (item.productName || '').toLowerCase();
                if (itemName.includes(query)) {
                    const qty = Number(item.quantity || 1);
                    const sell = Number(item.sellPrice || 0);
                    const cost = Number(item.costPrice || 0);
                    totalSoldPieces += qty;
                    totalSoldAmount += sell;
                    totalCostAmount += cost;
                    matchedRows.push({
                        date: dateFormatted,
                        customer: entry.customerName || 'General',
                        productName: item.productName,
                        size: item.size || '',
                        qty,
                        sell,
                        profit: sell - cost
                    });
                }
            });
        } else if ((entry.productName || '').toLowerCase().includes(query)) {
            const sell = Number(entry.sellPrice || 0);
            const cost = Number(entry.costPrice || 0);
            totalSoldPieces += 1;
            totalSoldAmount += sell;
            totalCostAmount += cost;
            matchedRows.push({
                date: dateFormatted,
                customer: entry.customerName || 'General',
                productName: entry.productName,
                size: '',
                qty: 1,
                sell,
                profit: sell - cost
            });
        }
    });

    const matchingCatalogProducts = productCatalog.filter(p => (p.name || '').toLowerCase().includes(query));
    let stockInfoHtml = '';
    if (matchingCatalogProducts.length > 0) {
        stockInfoHtml = matchingCatalogProducts.map(p => {
            const sizesArr = Array.isArray(p.sizes) ? p.sizes : [];
            const remStock = sizesArr.length > 0
                ? sizesArr.reduce((s, x) => s + Number(x.qty || 0), 0)
                : Number(p.stockQty || 0);
            const sizeList = sizesArr.length > 0
                ? sizesArr.map(s => `${s.size}: ${s.qty}টি`).join(', ')
                : `মোট: ${remStock}টি`;
            return `<div class="text-xs text-indigo-300 bg-slate-900/90 border border-indigo-500/30 rounded-lg px-3 py-1.5 flex justify-between items-center">
                <span>বর্তমান স্টক (<b>${p.name}</b>):</span>
                <span class="font-bold text-amber-300">${remStock} পিস (${sizeList})</span>
            </div>`;
        }).join('');
    }

    const totalProfit = totalSoldAmount - totalCostAmount;

    if (matchedRows.length === 0 && matchingCatalogProducts.length === 0) {
        resultBox.innerHTML = `<div class="text-center py-4 text-xs text-slate-400 bg-slate-900/70 rounded-xl border border-slate-700">"${queryText}" নামে কোনো প্রোডাক্ট বা বিক্রয় তথ্য পাওয়া যায়নি।</div>`;
        resultBox.classList.remove('hidden');
        return;
    }

    resultBox.innerHTML = `
        <div class="grid grid-cols-3 gap-2 bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-center">
            <div>
                <span class="text-[10px] text-slate-400 block">মোট বিক্রি (পিস)</span>
                <span class="text-sm font-extrabold text-indigo-400">${totalSoldPieces} পিস</span>
            </div>
            <div>
                <span class="text-[10px] text-slate-400 block">মোট বিক্রয় টাকা</span>
                <span class="text-sm font-extrabold text-slate-100">৳${totalSoldAmount.toLocaleString('en-IN')}</span>
            </div>
            <div>
                <span class="text-[10px] text-slate-400 block">মোট লাভ</span>
                <span class="text-sm font-extrabold ${totalProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}">৳${totalProfit.toLocaleString('en-IN')}</span>
            </div>
        </div>
        ${stockInfoHtml}
        <div class="max-h-52 overflow-y-auto space-y-1.5 pr-0.5">
            ${matchedRows.map(r => `
                <div class="bg-slate-900/90 border border-slate-700/70 rounded-lg p-2 flex justify-between items-center text-xs">
                    <div>
                        <div class="font-semibold text-slate-200">${r.productName} ${r.size ? `<span class="text-indigo-400">[${r.size}]</span>` : ''} × <b>${r.qty} পিস</b></div>
                        <div class="text-[10px] text-slate-400">${r.date} • কাস্টমার: ${r.customer}</div>
                    </div>
                    <div class="text-right">
                        <div class="font-bold text-slate-100">৳${r.sell.toLocaleString('en-IN')}</div>
                        <div class="text-[10px] ${r.profit >= 0 ? 'text-emerald-400' : 'text-red-400'}">${r.profit >= 0 ? '+' : ''}৳${r.profit}</div>
                    </div>
                </div>
            `).join('')}
        </div>
    `;
    resultBox.classList.remove('hidden');
};

window.clearGlobalProductSearch = function() {
    const input = document.getElementById('globalProductSearchInput');
    const resultBox = document.getElementById('globalProductSearchResult');
    const clearBtn = document.getElementById('clearProductSearchBtn');
    if (input) input.value = '';
    if (resultBox) {
        resultBox.classList.add('hidden');
        resultBox.innerHTML = '';
    }
    if (clearBtn) clearBtn.classList.add('hidden');
};

// =========================================================================
// DUE PAGE CUSTOMER SEARCH, TOTAL DUE & ONE-CLICK CLEAR ALL TO 0
// =========================================================================
window.handleDueCustomerSearch = function(queryText) {
    selectedDueCustomerQuery = queryText || '';
    const clearBtn = document.getElementById('clearDueSearchBtn');
    if (clearBtn) {
        if (selectedDueCustomerQuery.trim()) {
            clearBtn.classList.remove('hidden');
        } else {
            clearBtn.classList.add('hidden');
        }
    }
    renderDuePage();
};

window.clearDueCustomerSearch = function() {
    selectedDueCustomerQuery = '';
    const input = document.getElementById('dueCustomerSearchInput');
    const clearBtn = document.getElementById('clearDueSearchBtn');
    if (input) input.value = '';
    if (clearBtn) clearBtn.classList.add('hidden');
    renderDuePage();
};

window.clearAllDueForSearchedCustomer = async function() {
    const trimmedQuery = (selectedDueCustomerQuery || '').trim().toLowerCase();
    if (!trimmedQuery) return;

    const matchingDueEntries = allEntries.filter(item =>
        Number(item.dueAmount || 0) > 0 &&
        (item.customerName || 'কাস্টমার').toLowerCase().includes(trimmedQuery)
    );

    if (matchingDueEntries.length === 0) return;

    const totalSum = matchingDueEntries.reduce((sum, item) => sum + Number(item.dueAmount || 0), 0);
    const confirmMsg = `"${selectedDueCustomerQuery}"-এর মোট ${matchingDueEntries.length}টি এন্ট্রির সর্বমোট বাকি ৳${totalSum.toLocaleString('en-IN')} একবারেই ০ (শূন্য) করতে চান? (সেলস পেজে বিক্রয় হিসাব অপরিবর্তিত থাকবে)`;
    if (!confirm(confirmMsg)) return;

    try {
        await Promise.all(
            matchingDueEntries.map(entry =>
                updateDoc(doc(db, "cerrygant_sales", entry.id), { dueAmount: 0 })
            )
        );
        alert(`"${selectedDueCustomerQuery}"-এর সব বাকি (৳${totalSum.toLocaleString('en-IN')}) সফলভাবে ০ করা হয়েছে!`);
        renderDuePage();
    } catch (err) {
        alert("বাকি ০ করতে সমস্যা হয়েছে: " + err.message);
    }
};

// =========================================================================
// AUTH & NAVIGATION
// =========================================================================
window.handleAuth = function(e) {
    e.preventDefault();
    const pin = document.getElementById('pinInput').value;
    if(pin === DEFAULT_PIN) {
        document.getElementById('authModal').classList.add('hidden');
        document.getElementById('mainApp').classList.remove('hidden');
        localStorage.setItem('cerrygant_authenticated', 'true');
        initApp();
    } else {
        document.getElementById('authError').classList.remove('hidden');
    }
};

window.logout = function() {
    localStorage.removeItem('cerrygant_authenticated');
    location.reload();
};

window.switchTab = function(tabName) {
    const salesPage = document.getElementById('salesPage');
    const duePage = document.getElementById('duePage');
    const tabSalesBtn = document.getElementById('tabSalesBtn');
    const tabDueBtn = document.getElementById('tabDueBtn');

    if(tabName === 'sales') {
        salesPage.classList.remove('hidden');
        duePage.classList.add('hidden');
        tabSalesBtn.className = "py-2 text-xs font-bold rounded-lg bg-indigo-600 text-white transition";
        tabDueBtn.className = "py-2 text-xs font-bold rounded-lg text-slate-400 hover:text-white transition";
    } else {
        salesPage.classList.add('hidden');
        duePage.classList.remove('hidden');
        tabDueBtn.className = "py-2 text-xs font-bold rounded-lg bg-amber-600 text-white transition";
        tabSalesBtn.className = "py-2 text-xs font-bold rounded-lg text-slate-400 hover:text-white transition";
        renderDuePage();
    }
};

function initApp() {
    setAutoDateTime();
    resetSizeDropdownAndBanner();
    renderMonthlySalesSummary();

    onSnapshot(collection(db, "cerrygant_products"), (snapshot) => {
        productCatalog = [];
        snapshot.forEach((docSnap) => {
            productCatalog.push({ id: docSnap.id, ...docSnap.data() });
        });
        productCatalog.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        renderCatalogManagerList();

        const searchInput = document.getElementById('globalProductSearchInput');
        if (searchInput && searchInput.value.trim()) {
            handleGlobalProductSearch(searchInput.value);
        }
    }, (error) => {
        console.error("Product Catalog Error: ", error);
    });
    
    onSnapshot(collection(db, "cerrygant_sales"), (snapshot) => {
        allEntries = [];
        let totalSalesVal = 0;
        let totalNetProfitVal = 0;

        snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            allEntries.push({ id: docSnap.id, ...data });
            totalSalesVal += Number(data.sellPrice || 0);
            totalNetProfitVal += Number(data.profit || 0);
        });

        allEntries.sort((a,b) => new Date(b.dateTime) - new Date(a.dateTime));

        renderFilteredHistory();
        renderDuePage();
        renderMonthlySalesSummary();
        updateSummary(totalSalesVal, totalNetProfitVal);

        const searchInput = document.getElementById('globalProductSearchInput');
        if (searchInput && searchInput.value.trim()) {
            handleGlobalProductSearch(searchInput.value);
        }
    }, (error) => {
        console.error("Firestore Error: ", error);
    });

    onSnapshot(collection(db, "cerrygant_notes"), (snapshot) => {
        dateNotes = {};
        snapshot.forEach((docSnap) => {
            dateNotes[docSnap.id] = docSnap.data().noteText || '';
        });
        renderFilteredHistory();
    });

    onSnapshot(doc(db, "cerrygant_meta", "investment"), (docSnap) => {
        if (docSnap.exists()) {
            const amt = docSnap.data().amount || 0;
            const disp = document.getElementById('investmentDisplay');
            if(disp) disp.innerText = `৳ ${Number(amt).toLocaleString('en-IN')}`;
        }
    });
}

// =========================================================================
// CART MANAGEMENT WITH SIZE & STOCK VALIDATION
// =========================================================================
window.addCartItem = function() {
    const catalogId = document.getElementById('selectedCatalogId').value;
    const name = document.getElementById('cartProductName').value.trim();
    const size = document.getElementById('cartProductSize').value;
    const qty = parseInt(document.getElementById('cartProductQty').value) || 1;
    const unitCost = parseFloat(document.getElementById('cartCostPrice').value) || 0;
    const unitSell = parseFloat(document.getElementById('cartSellPrice').value) || 0;

    if(!name) {
        alert("দয়া করে প্রোডাক্টের নাম লিখুন!");
        return;
    }

    const matchedProd = productCatalog.find(p => p.id === catalogId || (p.name || '').trim().toLowerCase() === name.toLowerCase());
    if (matchedProd) {
        const sizesArr = Array.isArray(matchedProd.sizes) ? matchedProd.sizes : [];
        if (sizesArr.length > 0 && size) {
            const sizeObj = sizesArr.find(s => s.size === size);
            const alreadyInCartQty = currentCart
                .filter(c => c.catalogId === matchedProd.id && c.size === size)
                .reduce((sum, c) => sum + c.quantity, 0);
            const available = sizeObj ? Number(sizeObj.qty || 0) : 0;

            if (qty + alreadyInCartQty > available) {
                alert(`দুঃখিত! "${matchedProd.name}" (${size} সাইজ) স্টকে মাত্র ${available} পিস আছে।`);
                return;
            }
        }
    }

    const totalCostForThisItem = unitCost * qty;
    const totalSellForThisItem = unitSell * qty;

    currentCart.push({
        catalogId: matchedProd ? matchedProd.id : '',
        productName: name,
        size: size || '',
        quantity: qty,
        unitCost: unitCost,
        unitSell: unitSell,
        costPrice: totalCostForThisItem,
        sellPrice: totalSellForThisItem
    });

    document.getElementById('selectedCatalogId').value = '';
    document.getElementById('cartProductName').value = '';
    document.getElementById('cartProductQty').value = '1';
    document.getElementById('cartCostPrice').value = '';
    document.getElementById('cartSellPrice').value = '';
    resetSizeDropdownAndBanner();

    renderCartUI();
};

window.removeCartItem = function(index) {
    currentCart.splice(index, 1);
    renderCartUI();
};

function renderCartUI() {
    const container = document.getElementById('cartItemsList');
    if(!container) return;

    if(currentCart.length === 0) {
        container.innerHTML = `<div class="text-xs text-slate-500 italic">কোনো প্রোডাক্ট যোগ করা হয়নি</div>`;
        document.getElementById('previewBox').classList.add('hidden');
        return;
    }

    let html = '';
    let totalCost = 0;
    let totalSell = 0;

    currentCart.forEach((item, idx) => {
        totalCost += item.costPrice;
        totalSell += item.sellPrice;
        const sizeTag = item.size ? `<span class="text-amber-300 font-semibold">[${item.size}]</span> ` : '';
        html += `
            <div class="bg-slate-900 border border-slate-700 p-2 rounded-lg flex justify-between items-center text-xs">
                <div>
                    <span class="font-bold text-slate-200">${item.productName}</span> ${sizeTag}
                    <span class="text-indigo-400 font-semibold">(${item.quantity}টি)</span>
                    <div class="text-[10px] text-slate-400">কেনা: ৳${item.costPrice} | বিক্রি: ৳${item.sellPrice}</div>
                </div>
                <button type="button" onclick="removeCartItem(${idx})" class="text-red-400 hover:text-red-300 px-2 py-1">❌</button>
            </div>
        `;
    });

    container.innerHTML = html;

    const profit = totalSell - totalCost;
    const previewBox = document.getElementById('previewBox');
    const previewVal = document.getElementById('previewValue');
    previewBox.classList.remove('hidden');

    if(profit >= 0) {
        previewBox.className = "p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-sm font-medium flex justify-between items-center";
        previewVal.innerText = `+৳ ${profit.toLocaleString('en-IN')} (মোট লাভ)`;
    } else {
        previewBox.className = "p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 text-sm font-medium flex justify-between items-center";
        previewVal.innerText = `-৳ ${Math.abs(profit).toLocaleString('en-IN')} (মোট ক্ষতি)`;
    }
}

// =========================================================================
// SAVE SALE & AUTOMATICALLY DEDUCT STOCK QUANTITY BY SIZE
// =========================================================================
async function deductStockForSoldItems(soldItems) {
    const deductionsByProduct = {};

    soldItems.forEach(item => {
        const prod = productCatalog.find(p =>
            (item.catalogId && p.id === item.catalogId) ||
            (p.name || '').trim().toLowerCase() === (item.productName || '').trim().toLowerCase()
        );
        if (!prod) return;

        if (!deductionsByProduct[prod.id]) {
            deductionsByProduct[prod.id] = { prod, items: [] };
        }
        deductionsByProduct[prod.id].items.push(item);
    });

    for (const prodId in deductionsByProduct) {
        const { prod, items } = deductionsByProduct[prodId];
        const updatedSizes = Array.isArray(prod.sizes) ? prod.sizes.map(s => ({ ...s })) : [];
        let totalDeducted = 0;

        items.forEach(sold => {
            const qtySold = Number(sold.quantity || 1);
            totalDeducted += qtySold;

            if (updatedSizes.length > 0) {
                const targetSize = sold.size
                    ? updatedSizes.find(s => s.size.toLowerCase() === sold.size.toLowerCase())
                    : updatedSizes.find(s => Number(s.qty) > 0);
                if (targetSize) {
                    targetSize.qty = Math.max(0, Number(targetSize.qty || 0) - qtySold);
                }
            }
        });

        const newTotalStock = updatedSizes.length > 0
            ? updatedSizes.reduce((sum, s) => sum + Number(s.qty || 0), 0)
            : Math.max(0, Number(prod.stockQty || 0) - totalDeducted);

        await updateDoc(doc(db, "cerrygant_products", prodId), {
            sizes: updatedSizes,
            stockQty: newTotalStock,
            updatedAt: new Date()
        });
    }
}

window.handleAddEntry = async function(e) {
    e.preventDefault();
    if(currentCart.length === 0) {
        alert("দয়া করে অন্তত একটি প্রোডাক্ট যোগ করুন!");
        return;
    }

    const dateTime = document.getElementById('entryDateTime').value;
    const customerName = document.getElementById('customerName').value || 'General';
    const dueAmount = parseFloat(document.getElementById('dueAmount').value) || 0;

    let totalCost = currentCart.reduce((sum, i) => sum + i.costPrice, 0);
    let totalSell = currentCart.reduce((sum, i) => sum + i.sellPrice, 0);
    let profit = totalSell - totalCost;
    
    let productNameSummary = currentCart.map(i => {
        const sizeText = i.size ? ` - ${i.size}` : '';
        return `${i.productName}${sizeText} (${i.quantity}টি)`;
    }).join(', ');

    try {
        const itemsToSave = [...currentCart];

        await addDoc(collection(db, "cerrygant_sales"), {
            dateTime,
            items: itemsToSave,
            productName: productNameSummary,
            customerName,
            customerNote: '', 
            saleNote: '',
            costPrice: totalCost,
            sellPrice: totalSell,
            dueAmount,
            profit,
            createdAt: new Date()
        });

        await deductStockForSoldItems(itemsToSave);
        
        currentCart = [];
        renderCartUI();
        document.getElementById('entryForm').reset();
        document.getElementById('previewBox').classList.add('hidden');
        resetSizeDropdownAndBanner();
        setAutoDateTime();
        alert("সেলস এন্ট্রি সেভ হয়েছে এবং স্টক থেকে অটোমেটিক কমে গেছে!");
    } catch (err) {
        alert("ডাটা সেভ করতে সমস্যা হয়েছে: " + err.message);
    }
};

// =========================================================================
// HISTORY, INDIVIDUAL SALE NOTE, EDIT, DUE & SUMMARY FUNCTIONS
// =========================================================================
window.filterBySpecificDate = function(val) {
    selectedSearchDate = val; 
    const clearBtn = document.getElementById('clearDateBtn');
    if(clearBtn) clearBtn.classList.remove('hidden');
    renderFilteredHistory();
};

window.clearDateFilter = function() {
    selectedSearchDate = '';
    const dateInput = document.getElementById('specificDateFilter');
    if(dateInput) dateInput.value = '';
    const clearBtn = document.getElementById('clearDateBtn');
    if(clearBtn) clearBtn.classList.add('hidden');
    renderFilteredHistory();
};

function renderFilteredHistory() {
    let filtered = allEntries.filter(item => {
        if (!item.dateTime) return false;
        const itemDateStr = item.dateTime.split('T')[0];
        if (selectedSearchDate) {
            return itemDateStr === selectedSearchDate;
        }
        return true;
    });

    renderDateGroupedHistory(filtered);
}

window.saveIndividualSaleNote = async function(entryId) {
    const inputEl = document.getElementById(`saleNoteInput_${entryId}`);
    if (!inputEl) return;
    const noteText = inputEl.value;

    try {
        await updateDoc(doc(db, "cerrygant_sales", entryId), {
            saleNote: noteText
        });
        alert("এই সেলের নোট সেভ হয়েছে!");
    } catch (err) {
        alert("সেলের নোট সেভ করতে সমস্যা হয়েছে: " + err.message);
    }
};

window.editEntry = function(id) {
    const item = allEntries.find(e => e.id === id);
    if (!item) return;

    document.getElementById('editEntryId').value = item.id;
    document.getElementById('editCustomerName').value = item.customerName || '';
    document.getElementById('editProductName').value = item.productName || '';
    document.getElementById('editCostPrice').value = item.costPrice || 0;
    document.getElementById('editSellPrice').value = item.sellPrice || 0;
    document.getElementById('editDueAmount').value = item.dueAmount || 0;

    document.getElementById('editModal').classList.remove('hidden');
};

window.closeEditModal = function() {
    document.getElementById('editModal').classList.add('hidden');
};

window.saveEditedEntry = async function() {
    const id = document.getElementById('editEntryId').value;
    const newName = document.getElementById('editProductName').value.trim();
    const newCust = document.getElementById('editCustomerName').value.trim();
    const costVal = parseFloat(document.getElementById('editCostPrice').value) || 0;
    const sellVal = parseFloat(document.getElementById('editSellPrice').value) || 0;
    const dueVal = parseFloat(document.getElementById('editDueAmount').value) || 0;
    const profitVal = sellVal - costVal;

    if(!newName) {
        alert("দয়া করে প্রোডাক্টের নাম লিখুন!");
        return;
    }

    try {
        await updateDoc(doc(db, "cerrygant_sales", id), {
            productName: newName,
            customerName: newCust,
            costPrice: costVal,
            sellPrice: sellVal,
            dueAmount: dueVal,
            profit: profitVal
        });
        closeEditModal();
        alert("সফলভাবে আপডেট করা হয়েছে!");
    } catch (err) {
        alert("আপডেট করতে সমস্যা হয়েছে: " + err.message);
    }
};

window.updateDueAmount = async function(id) {
    const item = allEntries.find(e => e.id === id);
    if (!item) return;

    const newDueInput = prompt(`কাস্টমার (${item.customerName || 'N/A'})-এর নতুন বাকি অ্যামাউন্ট দিন (০ দিলে বাকি পরিশোধ হিসেবে মার্ক হবে):`, item.dueAmount || 0);
    if(newDueInput === null) return;

    const updatedDue = parseFloat(newDueInput) || 0;

    try {
        await updateDoc(doc(db, "cerrygant_sales", id), {
            dueAmount: updatedDue
        });
        alert(updatedDue === 0 ? "বাকি ০ টাকা হয়েছে এবং বাকির খাতা থেকে রিমুভ করা হয়েছে! (সেলস পেজে বিক্রয় রেকর্ড অপরিবর্তিত থাকবে)" : "বাকি সফলভাবে আপডেট করা হয়েছে!");
        renderDuePage();
    } catch(err) {
        alert("এরর: " + err.message);
    }
};

window.saveCustomerNote = async function(id) {
    const noteEl = document.getElementById(`custNote_${id}`);
    if(!noteEl) return;
    const customerNote = noteEl.value;

    try {
        await updateDoc(doc(db, "cerrygant_sales", id), { customerNote });
        alert("কাস্টমার নোট সেভ হয়েছে!");
    } catch(err) {
        alert("নোট সেভ করতে সমস্যা হয়েছে: " + err.message);
    }
};

window.deleteEntry = async function(id) {
    if(confirm("আপনি কি নিশ্চিত এই এন্ট্রি সম্পূর্ণ মুছে ফেলতে চান? (বিক্রয় পেজ ও বাকির খাতা উভয় জায়গা থেকেই চিরতরে মুছে যাবে)")) {
        await deleteDoc(doc(db, "cerrygant_sales", id));
    }
};

window.saveDateNote = async function(dateStr) {
    const noteInput = document.getElementById(`noteInput_${dateStr}`);
    if(!noteInput) return;
    const noteText = noteInput.value;

    try {
        await setDoc(doc(db, "cerrygant_notes", dateStr), { noteText });
        alert("নোট সফলভাবে সেভ হয়েছে!");
    } catch(err) {
        alert("নোট সেভ করতে সমস্যা হয়েছে: " + err.message);
    }
};

window.toggleEditInvestment = function() {
    document.getElementById('investmentEditForm').classList.toggle('hidden');
};

window.saveInvestment = async function() {
    const amount = parseFloat(document.getElementById('newInvestmentInput').value) || 0;
    await setDoc(doc(db, "cerrygant_meta", "investment"), { amount });
    document.getElementById('investmentEditForm').classList.add('hidden');
};

function renderDateGroupedHistory(entries) {
    const list = document.getElementById('historyList');
    const countEl = document.getElementById('entryCount');
    if(countEl) countEl.innerText = `${entries.length} টি এন্ট্রি`;
    
    if(!list) return;

    if(entries.length === 0) {
        list.innerHTML = `<div class="text-center py-8 text-slate-500 text-xs">কোনো বিক্রয় তথ্য পাওয়া যায়নি</div>`;
        return;
    }

    let grouped = {};
    entries.forEach(item => {
        const dateStr = item.dateTime ? item.dateTime.split('T')[0] : 'Unknown';
        if(!grouped[dateStr]) grouped[dateStr] = [];
        grouped[dateStr].push(item);
    });

    let html = '';
    for(let dateStr in grouped) {
        let dayItems = grouped[dateStr];
        let daySell = dayItems.reduce((sum, i) => sum + Number(i.sellPrice || 0), 0);
        let dayProfit = dayItems.reduce((sum, i) => sum + Number(i.profit || 0), 0);
        let dayDue = dayItems.reduce((sum, i) => sum + Number(i.dueAmount || 0), 0);

        let formattedDateHeader = new Date(dateStr).toLocaleDateString('bn-BD', {
            year: 'numeric', month: 'long', day: 'numeric'
        });

        html += `
            <div class="bg-slate-800 border border-slate-700 rounded-2xl p-4 shadow-md space-y-3">
                <div class="border-b border-slate-700 pb-2.5 flex flex-col gap-1.5">
                    <div class="flex justify-between items-center">
                        <span class="text-xs font-bold text-indigo-400"><i class="fa-solid fa-calendar-day mr-1"></i> ${formattedDateHeader}</span>
                        <span class="text-[10px] text-slate-400">${dayItems.length} টি এন্ট্রি</span>
                    </div>
                    <div class="grid grid-cols-3 gap-2 bg-slate-900/60 p-2 rounded-xl text-center">
                        <div>
                            <span class="text-[10px] text-slate-400 block">সেলস</span>
                            <span class="text-xs font-bold text-slate-100">৳${daySell.toLocaleString('en-IN')}</span>
                        </div>
                        <div>
                            <span class="text-[10px] text-slate-400 block">লাভ</span>
                            <span class="text-xs font-bold ${dayProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}">৳${dayProfit.toLocaleString('en-IN')}</span>
                        </div>
                        <div>
                            <span class="text-[10px] text-slate-400 block">বাকি</span>
                            <span class="text-xs font-bold text-amber-400">৳${dayDue.toLocaleString('en-IN')}</span>
                        </div>
                    </div>
                </div>

                <div class="space-y-2.5">
                    ${dayItems.map(item => {
                        const isProfit = item.profit >= 0;
                        const timeStr = new Date(item.dateTime).toLocaleTimeString('bn-BD', {hour: '2-digit', minute:'2-digit'});
                        const dueVal = Number(item.dueAmount || 0);
                        const custName = item.customerName || 'General';
                        const singleSaleNote = item.saleNote || '';

                        return `
                            <div class="bg-slate-900/90 border border-slate-700/60 rounded-xl p-2.5 space-y-2 text-xs">
                                <div class="flex justify-between items-center">
                                    <div class="space-y-0.5">
                                        <div class="font-semibold text-slate-200">${item.productName} <span class="text-indigo-300 font-normal">(${custName})</span></div>
                                        <div class="text-[11px] text-slate-400">
                                            কেনা: ৳${item.costPrice} | বিক্রি: ৳${item.sellPrice} ${dueVal > 0 ? `| <span class="text-amber-400 font-bold">বাকি: ৳${dueVal}</span>` : ''}
                                        </div>
                                        <div class="text-[9px] text-slate-500">${timeStr}</div>
                                    </div>
                                    <div class="text-right flex items-center gap-1.5">
                                        <div>
                                            <div class="font-bold ${isProfit ? 'text-emerald-400' : 'text-red-400'}">
                                                ${isProfit ? '+' : ''}৳ ${item.profit}
                                            </div>
                                        </div>
                                        <button onclick="editEntry('${item.id}')" title="এডিট" class="text-slate-400 hover:text-indigo-400 p-1">✏️</button>
                                        <button onclick="deleteEntry('${item.id}')" title="ডিলিট" class="text-slate-400 hover:text-red-400 p-1">🗑️</button>
                                    </div>
                                </div>

                                <!-- Individual Note Strictly For This Sale Entry -->
                                <div class="pt-1.5 border-t border-slate-800 flex gap-1.5 items-center">
                                    <input type="text" id="saleNoteInput_${item.id}" value="${singleSaleNote}" placeholder="এই সেলের নোট লিখুন..."
                                        class="bg-slate-950 border border-slate-700/80 rounded-lg px-2.5 py-1 text-[11px] text-slate-200 w-full focus:outline-none focus:border-indigo-500">
                                    <button type="button" onclick="saveIndividualSaleNote('${item.id}')"
                                        class="bg-indigo-600/80 hover:bg-indigo-600 text-white text-[11px] px-2.5 py-1 rounded-lg font-medium whitespace-nowrap">
                                        নোট সেভ
                                    </button>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }

    list.innerHTML = html;
}

function renderDuePage() {
    const dueListEl = document.getElementById('dueListPage');
    const totalDueCountEl = document.getElementById('totalDueCount');
    const summaryBanner = document.getElementById('searchedCustomerDueSummary');
    if(!dueListEl) return;

    const allDueEntries = allEntries.filter(item => Number(item.dueAmount || 0) > 0);
    const trimmedQuery = (selectedDueCustomerQuery || '').trim().toLowerCase();

    const filteredDueEntries = trimmedQuery
        ? allDueEntries.filter(item => (item.customerName || 'কাস্টমার').toLowerCase().includes(trimmedQuery))
        : allDueEntries;

    if (summaryBanner) {
        if (trimmedQuery) {
            const matchedCustomerDueTotal = filteredDueEntries.reduce((sum, item) => sum + Number(item.dueAmount || 0), 0);
            const zeroBtnHtml = filteredDueEntries.length > 0
                ? `<button type="button" onclick="clearAllDueForSearchedCustomer()"
                    class="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow transition">
                    সব বাকি ০ করুন
                   </button>`
                : '';

            summaryBanner.innerHTML = `
                <div>
                    <div class="text-xs text-slate-300">"<b class="text-amber-300">${selectedDueCustomerQuery}</b>"-এর মোট বাকি:</div>
                    <div class="text-base font-extrabold text-amber-400">৳ ${matchedCustomerDueTotal.toLocaleString('en-IN')} <span class="text-[11px] font-normal text-slate-400">(${filteredDueEntries.length} টি এন্ট্রি)</span></div>
                </div>
                ${zeroBtnHtml}
            `;
            summaryBanner.classList.remove('hidden');
        } else {
            summaryBanner.classList.add('hidden');
            summaryBanner.innerHTML = '';
        }
    }

    let totalDueSum = filteredDueEntries.reduce((sum, item) => sum + Number(item.dueAmount || 0), 0);
    if(totalDueCountEl) {
        totalDueCountEl.innerText = trimmedQuery
            ? `৳ ${totalDueSum.toLocaleString('en-IN')} ম্যাচড বাকি`
            : `৳ ${totalDueSum.toLocaleString('en-IN')} মোট বাকি`;
    }

    if(filteredDueEntries.length === 0) {
        dueListEl.innerHTML = `<div class="text-center py-8 text-slate-500 text-xs">${trimmedQuery ? `"${selectedDueCustomerQuery}" নামে কোনো বাকি পাওয়া যায়নি` : 'এই মুহূর্তে কোনো কাস্টমারের বাকি (due) নেই'}</div>`;
        return;
    }

    dueListEl.innerHTML = filteredDueEntries.map(item => {
        const dateFormatted = new Date(item.dateTime).toLocaleString('bn-BD', { month: 'short', day: 'numeric', year: 'numeric' });
        const custNote = item.customerNote || '';

        return `
            <div class="bg-slate-900 border border-amber-500/30 rounded-xl p-3 space-y-2.5">
                <div class="flex justify-between items-start">
                    <div>
                        <div class="text-xs font-bold text-slate-100">${item.customerName || 'কাস্টমার'} <span class="text-[10px] text-slate-400 font-normal">(${item.productName})</span></div>
                        <div class="text-sm text-amber-400 font-bold mt-0.5">বাকি: ৳${item.dueAmount}</div>
                        <div class="text-[10px] text-slate-500 mt-0.5">তারিখ: ${dateFormatted}</div>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <button onclick="updateDueAmount('${item.id}')" class="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs px-2.5 py-1 rounded-lg hover:bg-amber-500/30 font-medium">বাকি পরিবর্তন/০</button>
                    </div>
                </div>
                <div class="flex gap-2 items-center pt-2 border-t border-slate-800">
                    <input type="text" id="custNote_${item.id}" value="${custNote}" placeholder="এই কাস্টমার সম্পর্কে নোট লিখুন..." class="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-200 w-full focus:outline-none focus:border-amber-500">
                    <button onclick="saveCustomerNote('${item.id}')" class="bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-xs px-2.5 py-1 rounded-lg whitespace-nowrap">নোট সেভ</button>
                </div>
            </div>
        `;
    }).join('');
}

function updateSummary(sales, profit) {
    const salesEl = document.getElementById('totalSales');
    if(salesEl) salesEl.innerText = `৳ ${sales.toLocaleString('en-IN')}`;
    
    const profitEl = document.getElementById('totalProfitLoss');
    if(profitEl) {
        profitEl.innerText = `${profit >= 0 ? '+' : ''}৳ ${profit.toLocaleString('en-IN')}`;
        profitEl.className = `text-xl font-bold mt-1 ${profit >= 0 ? 'text-emerald-400' : 'text-red-400'}`;
    }
}

if(localStorage.getItem('cerrygant_authenticated') === 'true') {
    const authModal = document.getElementById('authModal');
    const mainApp = document.getElementById('mainApp');
    if(authModal) authModal.classList.add('hidden');
    if(mainApp) mainApp.classList.remove('hidden');
    initApp();
}