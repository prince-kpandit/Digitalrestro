"use client";

import { useEffect, useMemo, useState } from "react";

type Item = { id:string; name:string; unit:string; quantity_on_hand:number; reorder_level:number; unit_cost_paisa:number; is_active:boolean };
type Expense = { id:string; category:string; description:string|null; amount_paisa:number; expense_date:string };
type Supplier = {id:string;name:string;contact_name:string|null;phone:string|null};
type PurchaseOrder = {id:string;order_number:string;status:string;lines:{id:string;item_id:string;quantity_ordered:number;quantity_received:number;unit_cost_paisa:number}[]};
type Forecast = { item_id:string; item_name:string; unit:string; quantity_on_hand:number; reorder_level:number; usage_in_period:number; average_daily_usage:number; estimated_days_remaining:number|null; suggested_reorder_quantity:number; forecast_status:"low_stock"|"no_usage_data"|"reorder_soon"|"healthy" };

export default function InventoryBoard({initialItems,initialExpenses}:{initialItems:Item[];initialExpenses:Expense[]}) {
  const [items,setItems] = useState(initialItems);
  const [expenses,setExpenses] = useState(initialExpenses);
  const [message,setMessage] = useState("");
  const [forecasts,setForecasts] = useState<Forecast[]>([]);
  const [forecastLoading,setForecastLoading] = useState(true);
  const [suppliers,setSuppliers] = useState<Supplier[]>([]);
  const [purchaseOrders,setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [supplierName,setSupplierName] = useState("");
  const [poSupplier,setPoSupplier] = useState("");
  const [poItem,setPoItem] = useState("");
  const [poQuantity,setPoQuantity] = useState("1");
  const [poCost,setPoCost] = useState("0");
  const [busy,setBusy] = useState(false);
  const [name,setName] = useState("");
  const [unit,setUnit] = useState("kg");
  const [qty,setQty] = useState("0");
  const [reorder,setReorder] = useState("0");
  const [cost,setCost] = useState("0");
  const [expenseCategory,setExpenseCategory] = useState("utilities");
  const [expenseAmount,setExpenseAmount] = useState("");
  const [expenseDescription,setExpenseDescription] = useState("");

  const lowStock = useMemo(()=>items.filter(i=>Number(i.quantity_on_hand)<=Number(i.reorder_level)),[items]);
  const totalValue = useMemo(()=>items.reduce((s,i)=>s+Number(i.quantity_on_hand)*Number(i.unit_cost_paisa),0),[items]);

  useEffect(()=>{let active=true;Promise.all([fetch("/api/inventory/suppliers",{cache:"no-store"}),fetch("/api/inventory/purchase-orders",{cache:"no-store"})]).then(async ([a,b])=>{if(!a.ok||!b.ok)throw new Error();const [x,y]=await Promise.all([a.json(),b.json()]);if(active){setSuppliers(x.suppliers??[]);setPurchaseOrders(y.purchaseOrders??[]);}}).catch(()=>{if(active)setMessage("Supplier or purchase-order data is temporarily unavailable.");});return()=>{active=false;};},[]);
  useEffect(()=>{let active=true;fetch("/api/inventory/forecast?lookback=30&cover=14",{cache:"no-store"}).then(r=>r.ok?r.json():Promise.reject()).then(d=>{if(active)setForecasts(d.forecasts??[]);}).catch(()=>{if(active)setMessage("Inventory forecast is temporarily unavailable.");}).finally(()=>{if(active)setForecastLoading(false);});return()=>{active=false;};},[]);

  async function addItem(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setMessage("");
    const res=await fetch("/api/inventory/items",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name,unit,quantity:Number(qty),reorderLevel:Number(reorder),unitCostPaisa:Number(cost)})});
    const data=await res.json().catch(()=>({}));
    if(res.ok){setItems(v=>[...v,data.item]);setName("");setQty("0");setReorder("0");setCost("0");setMessage("Ingredient added.");}
    else setMessage(data.error??"Could not add ingredient.");
    setBusy(false);
  }
  async function adjust(id:string,delta:number) {
    setBusy(true);setMessage("");
    const res=await fetch("/api/inventory/movement",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({itemId:id,quantity:Math.abs(delta),direction:delta>=0?"in":"out",reason:"manual_adjustment"})});
    const data=await res.json().catch(()=>({}));
    if(res.ok){setItems(v=>v.map(i=>i.id===id?{...i,quantity_on_hand:data.quantityOnHand}:i));setMessage("Stock updated.");}
    else setMessage(data.error??"Stock update failed.");
    setBusy(false);
  }
  async function addSupplier(e:React.FormEvent) { e.preventDefault();setBusy(true);const r=await fetch("/api/inventory/suppliers",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:supplierName})});const d=await r.json().catch(()=>({}));if(r.ok){setSuppliers(v=>[...v,d.supplier]);setSupplierName("");setMessage("Supplier added.");}else setMessage(d.error??"Could not add supplier.");setBusy(false); }
  async function createPurchaseOrder(e:React.FormEvent) { e.preventDefault();setBusy(true);const r=await fetch("/api/inventory/purchase-orders",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({supplierId:poSupplier,lines:[{itemId:poItem,quantity:Number(poQuantity),unitCostPaisa:Number(poCost)}]})});const d=await r.json().catch(()=>({}));if(r.ok){setMessage(`Purchase order ${d.purchaseOrder.order_number} created.`);const list=await fetch("/api/inventory/purchase-orders",{cache:"no-store"}).then(x=>x.json());setPurchaseOrders(list.purchaseOrders??[]);}else setMessage(d.error??"Could not create purchase order.");setBusy(false); }
  async function receivePurchaseOrder(po:PurchaseOrder) { const line=po.lines.find(l=>Number(l.quantity_received)<Number(l.quantity_ordered));if(!line)return;const remaining=Number(line.quantity_ordered)-Number(line.quantity_received);const r=await fetch(`/api/inventory/purchase-orders/${po.id}/receive`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({receipts:[{lineId:line.id,quantity:remaining}]})});const d=await r.json().catch(()=>({}));if(r.ok){setMessage(`Stock received for ${po.order_number}.`);const list=await fetch("/api/inventory/purchase-orders",{cache:"no-store"}).then(x=>x.json());setPurchaseOrders(list.purchaseOrders??[]);const refreshed=await fetch("/api/inventory/items",{method:"GET"});if(refreshed.ok){const itemData=await refreshed.json();if(Array.isArray(itemData.items))setItems(itemData.items);}}else setMessage(d.error??"Could not receive order."); }
  async function addExpense(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setMessage("");
    const res=await fetch("/api/inventory/expenses",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({category:expenseCategory,amountPaisa:Math.round(Number(expenseAmount)*100),description:expenseDescription})});
    const data=await res.json().catch(()=>({}));
    if(res.ok){setExpenses(v=>[data.expense,...v]);setExpenseAmount("");setExpenseDescription("");setMessage("Expense recorded.");}
    else setMessage(data.error??"Could not record expense.");
    setBusy(false);
  }

  return <main className="min-h-screen bg-slate-950 p-4 text-white md:p-7">
    <header className="mb-6"><h1 className="text-3xl font-bold">Inventory & Expenses</h1><p className="text-slate-400">Track ingredients, stock movements and operating costs.</p></header>
    {message&&<p role="status" className="mb-4 rounded-lg bg-slate-800 p-3">{message}</p>}
    <section className="mb-6 grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl bg-slate-900 p-4"><p className="text-sm text-slate-400">Active ingredients</p><b className="text-2xl">{items.length}</b></div>
      <div className="rounded-2xl bg-slate-900 p-4"><p className="text-sm text-slate-400">Low-stock alerts</p><b className="text-2xl">{lowStock.length}</b></div>
      <div className="rounded-2xl bg-slate-900 p-4"><p className="text-sm text-slate-400">Estimated stock value</p><b className="text-2xl">NPR {(totalValue/100).toLocaleString("en-NP",{maximumFractionDigits:2})}</b></div>
    </section>
    {lowStock.length>0&&<section className="mb-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4"><h2 className="font-semibold text-amber-300">Low stock</h2><p className="mt-1 text-sm text-slate-200">{lowStock.map(i=>i.name).join(", ")}</p></section>}
    <section className="mb-6 rounded-2xl bg-slate-900 p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-semibold">Stock forecast</h2><p className="text-sm text-slate-400">Based on recorded stock-out movements over the last 30 days; suggested quantity targets 14 days of cover.</p></div><span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">Advisory only</span></div>{forecastLoading?<p className="text-sm text-slate-400">Calculating forecast…</p>:<div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="text-slate-400"><tr><th className="p-2">Ingredient</th><th className="p-2">Daily use</th><th className="p-2">Days left</th><th className="p-2">Suggested reorder</th><th className="p-2">Status</th></tr></thead><tbody>{forecasts.map(f=><tr key={f.item_id} className="border-t border-slate-800"><td className="p-2 font-medium">{f.item_name}<span className="ml-1 text-slate-500">({f.unit})</span></td><td className="p-2">{Number(f.average_daily_usage).toFixed(3)}</td><td className="p-2">{f.estimated_days_remaining===null?"—":Number(f.estimated_days_remaining).toFixed(1)}</td><td className="p-2">{Number(f.suggested_reorder_quantity).toFixed(3)} {f.unit}</td><td className="p-2"><span className="rounded-full bg-slate-800 px-2 py-1 capitalize">{f.forecast_status.replaceAll("_"," ")}</span></td></tr>)}</tbody></table>{!forecasts.length&&<p className="p-3 text-slate-400">No active ingredients to forecast.</p>}</div>}</section>
    <section className="mb-6 grid gap-4 rounded-2xl bg-slate-900 p-4 lg:grid-cols-2"><div><h2 className="mb-3 text-xl font-semibold">Suppliers</h2><form onSubmit={addSupplier} className="flex gap-2"><input required minLength={2} maxLength={120} value={supplierName} onChange={e=>setSupplierName(e.target.value)} placeholder="Supplier / vendor name" className="min-w-0 flex-1 rounded-lg bg-slate-800 p-3"/><button disabled={busy} className="rounded-lg bg-white px-4 font-semibold text-slate-900">Add</button></form><div className="mt-3 space-y-2">{suppliers.map(s=><div key={s.id} className="rounded-lg bg-slate-800 p-3">{s.name}{s.phone&&<span className="ml-2 text-sm text-slate-400">{s.phone}</span>}</div>)}{!suppliers.length&&<p className="text-sm text-slate-400">No suppliers yet.</p>}</div></div><div><h2 className="mb-3 text-xl font-semibold">Purchase orders</h2><form onSubmit={createPurchaseOrder} className="grid gap-2"><select required value={poSupplier} onChange={e=>setPoSupplier(e.target.value)} className="rounded-lg bg-slate-800 p-3"><option value="">Select supplier</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><select required value={poItem} onChange={e=>setPoItem(e.target.value)} className="rounded-lg bg-slate-800 p-3"><option value="">Select ingredient</option>{items.map(i=><option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}</select><div className="grid grid-cols-2 gap-2"><input required type="number" min="0.001" step="0.001" value={poQuantity} onChange={e=>setPoQuantity(e.target.value)} placeholder="Quantity" className="rounded-lg bg-slate-800 p-3"/><input required type="number" min="0" step="1" value={poCost} onChange={e=>setPoCost(e.target.value)} placeholder="Unit cost (paisa)" className="rounded-lg bg-slate-800 p-3"/></div><button disabled={busy||!suppliers.length||!items.length} className="rounded-lg bg-white p-3 font-semibold text-slate-900">Create purchase order</button></form><div className="mt-4 space-y-2">{purchaseOrders.map(po=><div key={po.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-800 p-3"><div><b>{po.order_number}</b><p className="text-sm capitalize text-slate-400">{po.status.replaceAll("_"," ")} · {po.lines.length} line(s)</p></div>{['ordered','partially_received'].includes(po.status)&&<button onClick={()=>receivePurchaseOrder(po)} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm">Receive outstanding</button>}</div>)}{!purchaseOrders.length&&<p className="text-sm text-slate-400">No purchase orders yet.</p>}</div></div></section>
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-2xl bg-slate-900 p-4">
        <h2 className="mb-3 text-xl font-semibold">Ingredients</h2>
        <form onSubmit={addItem} className="mb-5 grid grid-cols-2 gap-2">
          <input required value={name} onChange={e=>setName(e.target.value)} placeholder="Ingredient name" className="col-span-2 rounded-lg bg-slate-800 p-3"/>
          <select value={unit} onChange={e=>setUnit(e.target.value)} className="rounded-lg bg-slate-800 p-3"><option>kg</option><option>g</option><option>l</option><option>ml</option><option>pcs</option><option>pack</option></select>
          <input type="number" min="0" step="0.001" value={qty} onChange={e=>setQty(e.target.value)} placeholder="Opening stock" className="rounded-lg bg-slate-800 p-3"/>
          <input type="number" min="0" step="0.001" value={reorder} onChange={e=>setReorder(e.target.value)} placeholder="Reorder level" className="rounded-lg bg-slate-800 p-3"/>
          <input type="number" min="0" value={cost} onChange={e=>setCost(e.target.value)} placeholder="Cost per unit (paisa)" className="rounded-lg bg-slate-800 p-3"/>
          <button disabled={busy} className="col-span-2 rounded-lg bg-white p-3 font-semibold text-slate-900">Add ingredient</button>
        </form>
        <div className="space-y-2">{items.map(i=><div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-800 p-3">
          <div><b>{i.name}</b><p className="text-sm text-slate-400">{i.quantity_on_hand} {i.unit} · reorder at {i.reorder_level} {i.unit}</p></div>
          <div className="flex gap-2"><button disabled={busy} onClick={()=>adjust(i.id,-1)} className="rounded-lg bg-slate-700 px-3 py-2">−1</button><button disabled={busy} onClick={()=>adjust(i.id,1)} className="rounded-lg bg-emerald-700 px-3 py-2">+1</button></div>
        </div>)}{!items.length&&<p className="text-slate-400">No ingredients added yet.</p>}</div>
      </section>
      <section className="rounded-2xl bg-slate-900 p-4">
        <h2 className="mb-3 text-xl font-semibold">Record expense</h2>
        <form onSubmit={addExpense} className="grid gap-2">
          <select value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)} className="rounded-lg bg-slate-800 p-3"><option value="utilities">Utilities</option><option value="rent">Rent</option><option value="salary">Salary</option><option value="maintenance">Maintenance</option><option value="transport">Transport</option><option value="other">Other</option></select>
          <input required type="number" min="0.01" step="0.01" value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)} placeholder="Amount (NPR)" className="rounded-lg bg-slate-800 p-3"/>
          <input value={expenseDescription} onChange={e=>setExpenseDescription(e.target.value)} placeholder="Description (optional)" className="rounded-lg bg-slate-800 p-3"/>
          <button disabled={busy} className="rounded-lg bg-white p-3 font-semibold text-slate-900">Save expense</button>
        </form>
        <h3 className="mb-2 mt-6 font-semibold">Recent expenses</h3>
        <div className="space-y-2">{expenses.map(e=><div key={e.id} className="rounded-xl bg-slate-800 p-3"><div className="flex justify-between gap-2"><b className="capitalize">{e.category}</b><b>NPR {(e.amount_paisa/100).toFixed(2)}</b></div><p className="text-sm text-slate-400">{e.description||"—"} · {e.expense_date}</p></div>)}{!expenses.length&&<p className="text-sm text-slate-400">No expenses recorded.</p>}</div>
      </section>
    </div>
  </main>;
}
