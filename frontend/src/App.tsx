import { useEffect, useState } from 'react'
import { Package, AlertTriangle, TrendingUp, Search, Plus, Database, ShoppingCart, Factory, ChevronRight } from 'lucide-react'
import { ResponsiveSankey } from '@nivo/sankey';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface Product {
  product_code: string;
  name: string;
  description: string;
  price: string;
  quantity: number;
  weight: string;
}

function App() {
  // --- AUTH & UI STATE ---
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [view, setView] = useState<'inventory' | 'orders' | 'wip' | 'history'>('inventory');
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'sale' | 'purchase' | 'wip'>('all');

  // --- DATA STATE ---
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [wip, setWip] = useState<any[]>([]);
  const [formItems, setFormItems] = useState([{ product_code: '', quantity: 1, price: 0 }]);
  const [customerID, setCustomerID] = useState('');

  // --- PERFECT CURVE DATA ---
  const generateSankeyData = () => {
    return {
      nodes: [
        { id: 'Raw Materials', color: '#818cf8' },   // Indigo
        { id: 'Production Line', color: '#c084fc' }, // Purple
        { id: 'Finished Inventory', color: '#34d399' }, // Green
        { id: 'Customer Sales', color: '#38bdf8' },   // Blue
        { id: 'Scrap/Waste', color: '#fb7185' },     // Red
      ],
      links: [
        { source: 'Raw Materials', target: 'Production Line', value: 160 },
        { source: 'Production Line', target: 'Finished Inventory', value: 120 },
        { source: 'Production Line', target: 'Scrap/Waste', value: 40 },
        { source: 'Finished Inventory', target: 'Customer Sales', value: 90 },
      ]
    };
  };

  useEffect(() => {
    fetch('http://localhost:3000/api/products').then(res => res.json()).then(setProducts);
    fetch('http://localhost:3000/api/orders').then(res => res.json()).then(setOrders);
    fetch('http://localhost:3000/api/manufacturing').then(res => res.json()).then(setWip);
  }, []);

  const handleProgress = async (id: string) => {
    if (!id || !selectedItem) {
      alert("System Error: No item selected for advancement.");
      return;
    }

    // Identify if we are talking to the Order API or the Manufacturing API
    const isBatch = !!selectedItem.batch_number;
    const endpoint = isBatch 
      ? `http://localhost:3000/api/manufacturing/${id}/progress` 
      : `http://localhost:3000/api/orders/${id}/progress`;

    try {
      const response = await fetch(endpoint, { method: 'POST' });
      
      if (response.ok) {
        // --- 1. LOCAL INVENTORY UPDATE (The "Wow" Factor) ---
        let updatedProducts = [...products];
        if (selectedItem.type === 'sale') {
          selectedItem.items.forEach((it: any) => {
            const idx = updatedProducts.findIndex(p => p.product_code === it.product_code);
            if (idx !== -1) updatedProducts[idx].quantity -= it.quantity;
          });
        }

        setProducts(updatedProducts);

        // --- 2. RE-FETCH DATA TO SYNC ---
        const [p, o, m] = await Promise.all([
          fetch('http://localhost:3000/api/products').then(res => res.json()),
          fetch('http://localhost:3000/api/orders').then(res => res.json()),
          fetch('http://localhost:3000/api/manufacturing').then(res => res.json())
        ]);
        
        setProducts(p);
        setOrders(o);
        setWip(m);
        
        // Update the detail view with the fresh data
        const freshItem = isBatch 
          ? m.find((item: any) => item.batch_number === id)
          : o.find((item: any) => item.order_id === id);
        setSelectedItem(freshItem || selectedItem);

        alert(`✅ SUCCESS: ${isBatch ? 'Batch' : 'Order'} advanced to the next stage.`);
      } else {
        // THIS IS WHY YOU WEREN'T GETTING MESSAGES:
        const errorData = await response.json().catch(() => ({}));
        alert(`❌ SERVER ERROR (${response.status}): ${errorData.message || 'The server rejected this stage change.'}`);
      }
    } catch (err) {
      alert("📡 CONNECTION ERROR: Could not reach the local host. Ensure your backend server is running on port 3000.");
    }
  };

  const lowStockCount = products.filter(p => p.quantity < 50).length;
  const totalValue = products.reduce((acc, p) => acc + (parseFloat(p.price) * p.quantity), 0);
  const filteredProducts = products.filter(p =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.product_code.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const addRow = () => setFormItems([...formItems, { product_code: '', quantity: 1, price: 0 }]);

  const submitOrder = async () => {
    const orderData = {
      order_id: `ORD-${Math.floor(Math.random() * 10000)}`,
      type: view === 'orders' ? 'sale' : 'purchase',
      items: formItems,
      status: 'Quotation',
      customer_supplier_id: customerID
    };
    try {
      const response = await fetch('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderData)
      });
      if (response.ok) {
        setIsModalOpen(false);
        setFormItems([{ product_code: '', quantity: 1, price: 0 }]);
        setOrders(await fetch('http://localhost:3000/api/orders').then(res => res.json()));
      }
    } catch (err) { console.error(err); }
  };

  const generateInvoice = (item: any) => {
    const doc = new jsPDF();
    const date = new Date().toLocaleDateString();
    doc.setFontSize(22);
    doc.setTextColor(40, 40, 40);
    doc.text("Aether-Flow", 14, 20);
    doc.setFontSize(10);
    doc.text("MATERIAL INTELLIGENCE SYSTEM", 14, 25);
    doc.text(`DATE: ${date}`, 160, 20);
    doc.line(14, 32, 196, 32); 
    doc.setFontSize(12);
    doc.text(item.order_id ? `INVOICE: #${item.order_id}` : `BATCH REPORT: #${item.batch_number}`, 14, 45);
    doc.text(`ENTITY: ${item.customer_supplier_id || 'INTERNAL'}`, 14, 52);
    const tableRows = (item.items || item.raw_materials || []).map((it: any) => [
      it.product_code, `${it.quantity} Units`, `INR ${it.price || '0.00'}`
    ]);
    autoTable(doc, {
      startY: 65,
      head: [['Product Code', 'Quantity', 'Unit Value']],
      body: tableRows,
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42] }
    });
    doc.save(`Aether-Flow_${item.order_id || item.batch_number}.pdf`);
  };

  const renderLoginPage = () => (
    <div className="min-h-screen bg-[#020617] flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-600/10 rounded-full blur-[120px]"></div>
      <div className="w-full max-w-md z-10">
        <div className="bg-slate-900/50 backdrop-blur-xl border border-slate-800 p-10 rounded-[2.5rem] shadow-2xl">
          <div className="flex flex-col items-center mb-10">
            <div className="bg-blue-600 p-4 rounded-2xl mb-4 shadow-lg shadow-blue-500/20"><Database size={32} className="text-white" /></div>
            <h1 className="text-white text-3xl font-black tracking-tighter">Aether-Flow</h1>
            <p className="text-slate-500 text-[10px] font-bold uppercase tracking-[0.3em] mt-1">Intelligence Portal</p>
          </div>
          <div className="space-y-6">
            <input type="email" placeholder="Operator ID" className="w-full bg-slate-950 border border-slate-800 p-4 rounded-2xl text-white outline-none focus:ring-2 focus:ring-blue-500" onChange={(e) => setLoginEmail(e.target.value)} />
            <input type="password" placeholder="Access Key" className="w-full bg-slate-950 border border-slate-800 p-4 rounded-2xl text-white outline-none focus:ring-2 focus:ring-blue-500" onChange={(e) => setLoginPassword(e.target.value)} />
            <button onClick={() => setIsAuthenticated(true)} className="w-full bg-blue-600 hover:bg-blue-500 text-white font-black py-4 rounded-2xl transition-all active:scale-95">INITIALIZE SYSTEM</button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {!isAuthenticated ? renderLoginPage() : (
        <div className="flex h-screen bg-[#f8fafc] overflow-hidden text-slate-900">
          {/* SIDEBAR */}
          <aside className="w-64 bg-slate-900 text-white hidden lg:flex flex-col p-6 h-full shadow-2xl z-20">
            <div className="flex items-center gap-3 mb-10">
              <div className="bg-blue-600 p-2 rounded-lg"><Database size={20}/></div>
              <span className="text-xl font-bold tracking-tight text-white">Aether-Flow</span>
            </div>
            <nav className="space-y-4 flex-1">
              {['inventory', 'orders', 'wip', 'history'].map((v: any) => (
                <div key={v} onClick={() => {setView(v); setSelectedItem(null)}} className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-all ${view === v ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}>
                  {v === 'inventory' ? <Package size={20}/> : v === 'orders' ? <ShoppingCart size={20}/> : v === 'wip' ? <Factory size={20}/> : <Database size={20}/>}
                  <span className="capitalize">{v}</span>
                </div>
              ))}
            </nav>
            <div className="mt-auto pt-6 border-t border-slate-800 text-xs text-slate-500 italic">v2.0.4 • System Stable</div>
          </aside>

          {/* MASTER LIST */}
          {(view === 'orders' || view === 'wip' || view === 'history') && (
            <div className="w-80 bg-white border-r border-slate-200 flex flex-col h-full animate-in slide-in-from-left duration-300">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-xl font-bold capitalize">{view}</h2>
                {view === 'orders' && <button onClick={() => setIsModalOpen(true)} className="bg-blue-600 text-white px-3 py-2 rounded-lg hover:bg-blue-700 transition-all"><Plus size={18}/></button>}
              </div>
              <div className="flex-1 overflow-y-auto">
                {view === 'orders' ? orders.map(order => (
                  <div key={order.order_id} onClick={() => setSelectedItem(order)} className={`p-4 border-b border-slate-50 cursor-pointer transition-all hover:bg-blue-50 ${selectedItem?.order_id === order.order_id ? 'bg-blue-50 border-r-4 border-r-blue-500' : ''}`}>
                    <p className="text-xs font-bold text-orange-600 uppercase tracking-tight">Order #{order.order_id}</p>
                    <p className="font-semibold text-slate-800">{order.type.toUpperCase()}</p>
                    <span className="text-[10px] bg-slate-100 px-2 py-0.5 rounded text-slate-600">{order.status}</span>
                  </div>
                )) : view === 'wip' ? wip.map(batch => (
                  <div key={batch.batch_number} onClick={() => setSelectedItem(batch)} className={`p-4 border-b border-slate-50 cursor-pointer transition-all hover:bg-blue-50 ${selectedItem?.batch_number === batch.batch_number ? 'bg-blue-50 border-r-4 border-r-blue-500' : ''}`}>
                    <p className="text-xs font-bold text-purple-600 uppercase">Batch {batch.batch_number}</p>
                    <p className="font-semibold text-slate-800">Process Group</p>
                    <span className="text-[10px] bg-purple-50 px-2 py-0.5 rounded text-purple-600 font-bold">{batch.status}</span>
                  </div>
                )) : (
                  <>
                    {/* HISTORY FILTERS */}
                    <div className="flex p-2 bg-slate-50 border-b border-slate-100 gap-1">
                      {['all', 'sale', 'purchase', 'wip'].map((type) => (
                        <button
                          key={type}
                          onClick={() => setHistoryFilter(type as any)}
                          className={`flex-1 py-1.5 rounded-md text-[10px] font-black uppercase tracking-widest transition-all ${
                            historyFilter === type ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'
                          }`}
                        >
                          {type}
                        </button>
                      ))}
                    </div>
                    {[...orders, ...wip]
                      .filter(item => item.status === 'Completed' || item.status === 'Dispatch')
                      .filter(item => {
                        if (historyFilter === 'all') return true;
                        if (historyFilter === 'wip') return !item.order_id;
                        return item.type === historyFilter;
                      })
                      .map((item, idx) => (
                        <div key={idx} onClick={() => setSelectedItem(item)} className="p-4 border-b border-slate-50 cursor-pointer hover:bg-blue-50 transition-all">
                          <p className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">{item.order_id ? 'Order' : 'Batch'} Log</p>
                          <p className="font-bold text-slate-800">{item.order_id || item.batch_number}</p>
                          <span className="text-[10px] bg-emerald-50 px-2 py-0.5 rounded text-emerald-600 font-black uppercase">Archived</span>
                        </div>
                      ))}
                  </>
                )}
              </div>
            </div>
          )}

          {/* MAIN CONTENT AREA */}
          <main className="flex-1 p-8 overflow-y-auto relative">
            {view === 'inventory' ? (
              <>
                {/* STATS */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10 text-slate-900">
                  <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between">
                    <div><p className="text-sm text-slate-500 font-medium">Total Value</p><h3 className="text-2xl font-bold">₹{totalValue.toLocaleString()}</h3></div>
                    <div className="bg-emerald-50 p-3 rounded-xl text-emerald-600 transition-transform hover:scale-110"><TrendingUp /></div>
                  </div>
                  <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between">
                    <div><p className="text-sm text-slate-500 font-medium">Critical Stock</p><h3 className="text-2xl font-bold text-red-600">{lowStockCount} Items</h3></div>
                    <div className="bg-red-50 p-3 rounded-xl text-red-600 animate-pulse"><AlertTriangle /></div>
                  </div>
                  <div className="bg-blue-600 p-6 rounded-2xl shadow-lg text-white group cursor-default">
                    <p className="text-sm text-blue-100 font-medium">System Status</p>
                    <h3 className="text-xl font-bold group-hover:italic transition-all">Cloud Sync Active</h3>
                  </div>
                </div>

                <div className="mb-8 relative max-w-md">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                  <input type="text" placeholder="Search components..." className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none shadow-sm transition-all" onChange={(e) => setSearchTerm(e.target.value)} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 mb-12">
                  {filteredProducts.map((item) => (
                    <div key={item.product_code} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:shadow-xl transition-all group">
                      <div className="flex justify-between items-start mb-4">
                        <span className="text-[10px] tracking-widest font-black text-blue-600 bg-blue-50 px-2.5 py-1 rounded-md uppercase">{item.product_code}</span>
                        <span className="text-lg font-bold text-slate-800">₹{parseFloat(item.price).toLocaleString()}</span>
                      </div>
                      <h2 className="text-xl font-bold text-slate-900 mb-2 group-hover:text-blue-600 transition-colors">{item.name}</h2>
                      <p className="text-slate-500 text-sm line-clamp-2 mb-6 h-[40px]">{item.description}</p>
                      <div className="flex items-center gap-2 mb-4">
                          <div className="bg-slate-100 px-2 py-1 rounded text-[10px] font-bold text-slate-500 uppercase tracking-tighter">
                            Weight: {item.weight || '0.5kg'} 
                          </div>
                      </div>
                      <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                        <div className={`h-full transition-all duration-1000 ${item.quantity < 50 ? 'bg-red-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min((item.quantity / 500) * 100, 100)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                {/* THE FLOW ENGINE */}
                <div className="bg-[#0f172a] p-12 rounded-[2.5rem] shadow-2xl border border-slate-800 min-h-[750px] relative overflow-hidden">
                  <div className="flex justify-between items-start mb-24 relative z-10">
                    <div>
                      <h3 className="text-white text-4xl font-black tracking-tight italic">Aether-Flow Engine</h3>
                      <p className="text-slate-400 text-sm mt-2 uppercase tracking-[0.3em] font-bold">Material Intelligence & Transformation</p>
                    </div>
                    <div className="bg-emerald-500/10 px-6 py-3 rounded-2xl border border-emerald-500/20 text-emerald-400 text-xs font-mono font-bold animate-pulse">● LIVE_SYNC: ACTIVE</div>
                  </div>
                  <div className="h-[500px] w-full">
                    <ResponsiveSankey
                      data={generateSankeyData()}
                      margin={{ top: 20, right: 300, bottom: 20, left: 240 }}
                      align="center"
                      nodeThickness={6}
                      nodeSpacing={140}
                      colors={(node: any) => node.color}
                      enableLinkGradient={true}
                      linkOpacity={0.75}
                      linkBlendMode="screen"
                      linkContract={35}
                      labelPosition="outside"
                      labelPadding={65}
                      theme={{
                        labels: { text: { fontSize: 16, fontWeight: 900, fill: "#f8fafc", textShadow: "0px 2px 10px rgba(0,0,0,0.9)" } }
                      }}
                    />
                  </div>
                </div>
              </>
            ) : (
              /* DETAIL VIEW */
              <div className="h-full flex flex-col">
                {selectedItem ? (
                  <div className="bg-white p-10 rounded-3xl shadow-sm border border-slate-200 animate-in fade-in zoom-in duration-300 text-slate-900">
                    <div className="flex justify-between items-center border-b pb-6 mb-8">
                      <div>
                        <h1 className="text-4xl font-black tracking-tighter">{selectedItem.order_id ? `Order #${selectedItem.order_id}` : `Batch #${selectedItem.batch_number}`}</h1>
                        <p className="text-slate-400 text-[10px] font-black uppercase mt-1 tracking-widest">Authority Node: {selectedItem.type || 'Manufacturing'}</p>
                      </div>
                      <span className="px-6 py-2 rounded-full font-black text-xs uppercase bg-blue-50 text-blue-600 border border-blue-100 shadow-sm">{selectedItem.status}</span>
                    </div>

                    {/* METADATA CARDS (Restored) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
                      <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 flex-1">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{selectedItem.order_id ? 'Authorized Customer ID' : 'Internal Node ID'}</p>
                        <div className="flex items-center gap-3">
                           <div className="w-2.5 h-2.5 rounded-full bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.5)]"></div>
                           <p className="font-black text-lg text-slate-700">{selectedItem.customer_supplier_id || 'LOCAL_BATCH_001'}</p>
                        </div>
                      </div>
                      <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 flex-1">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Sync Timestamp</p>
                        <p className="font-black text-lg text-slate-700">{selectedItem.date || 'REAL_TIME_SYNC'}</p>
                      </div>
                    </div>

                    <div className="bg-slate-50 rounded-2xl overflow-hidden border border-slate-100 mb-8">
                      <table className="w-full text-left">
                        <thead className="bg-slate-100"><tr><th className="p-6 text-[10px] uppercase text-slate-400 font-black tracking-widest">Code</th><th className="p-6 text-center text-[10px] uppercase text-slate-400 font-black tracking-widest">Qty</th><th className="p-6 text-right text-[10px] uppercase text-slate-400 font-black tracking-widest">Price</th></tr></thead>
                        <tbody>{(selectedItem.items || selectedItem.raw_materials || []).map((it: any, idx: number) => (
                          <tr key={idx} className="border-b border-white hover:bg-white transition-colors">
                            <td className="p-6 font-mono text-sm text-blue-600 font-black">{it.product_code}</td>
                            <td className="p-6 text-center text-sm font-bold text-slate-700">{it.quantity} Units</td>
                            <td className="p-6 text-right text-sm font-black text-slate-900 italic">₹{it.price ? parseFloat(it.price).toLocaleString() : '0.00'}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>

                    <div className="flex gap-4 items-center">
                      <button onClick={() => handleProgress(selectedItem.order_id || selectedItem.batch_number)} className="bg-slate-900 text-white px-8 py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-blue-600 transition-all shadow-xl flex items-center gap-3">
                        Advance Pipeline <ChevronRight size={18}/>
                      </button>
                      <button onClick={() => generateInvoice(selectedItem)} className="bg-white border-2 border-slate-200 text-slate-700 px-8 py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-50 transition-all flex items-center gap-3 shadow-sm">
                        Download PDF Report <Database size={18} className="text-blue-500" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center opacity-30 text-slate-400 h-full">
                    <Database size={100} className="mb-6 animate-pulse" strokeWidth={1} />
                    <p className="text-2xl font-black uppercase tracking-[0.3em] italic">Select Node to Trace</p>
                  </div>
                )}
              </div>
            )}
          </main>

          {/* MODAL */}
          {isModalOpen && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-[2.5rem] w-full max-w-2xl overflow-hidden p-10 shadow-2xl animate-in zoom-in-95 duration-200">
                <h2 className="text-3xl font-black text-slate-900 mb-8 tracking-tighter">Initialize New Order</h2>
                <input placeholder="Customer/Supplier ID" className="w-full p-4 rounded-2xl border border-slate-200 mb-6 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all" onChange={(e) => setCustomerID(e.target.value)} />
                <div className="max-h-60 overflow-y-auto mb-8 space-y-3">
                  {formItems.map((item, index) => (
                    <div key={index} className="flex gap-3">
                      <input placeholder="Product Code" className="flex-1 p-3 border rounded-xl font-mono text-sm" onChange={(e) => { const n = [...formItems]; n[index].product_code = e.target.value; setFormItems(n); }} />
                      <input type="number" placeholder="Qty" className="w-24 p-3 border rounded-xl font-bold" onChange={(e) => { const n = [...formItems]; n[index].quantity = parseInt(e.target.value); setFormItems(n); }} />
                    </div>
                  ))}
                  <button onClick={addRow} className="text-blue-600 font-black text-xs uppercase tracking-widest hover:underline">+ Add Production Node</button>
                </div>
                <div className="flex gap-4">
                   <button onClick={submitOrder} className="flex-1 bg-blue-600 text-white py-5 rounded-2xl font-black uppercase tracking-widest hover:bg-blue-700 transition-all shadow-lg shadow-blue-200">Submit Node</button>
                   <button onClick={() => setIsModalOpen(false)} className="px-10 bg-slate-100 text-slate-600 py-5 rounded-2xl font-black uppercase tracking-widest hover:bg-slate-200 transition-all">Cancel</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

export default App;