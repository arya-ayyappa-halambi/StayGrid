import { useState } from "react";
import { CreditCard, Landmark, Lock, QrCode, ShieldCheck, X } from "lucide-react";
import { formatINR } from "../lib/currency";

interface PaymentGatewayModalProps {
  open: boolean;
  amountInr: number;
  title: string;
  initialMethod?: "UPI" | "CARD" | "NET_BANKING";
  onClose: () => void;
  onSuccess: (method: "UPI" | "CARD" | "NET_BANKING", txnRef: string) => Promise<void>;
}

export function PaymentGatewayModal({
  open,
  amountInr,
  title,
  initialMethod = "UPI",
  onClose,
  onSuccess,
}: PaymentGatewayModalProps) {
  const [method, setMethod] = useState<"UPI" | "CARD" | "NET_BANKING">(initialMethod);
  const [upiId, setUpiId] = useState("guest@okaxis");
  const [cardNumber, setCardNumber] = useState("4532 •••• •••• 8842");
  const [expiry, setExpiry] = useState("08/29");
  const [cvv, setCvv] = useState("•••");
  const [bank, setBank] = useState("HDFC Bank");
  const [processing, setProcessing] = useState(false);

  if (!open) return null;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    await new Promise((r) => setTimeout(r, 900));
    const txnRef = `TXN-${Date.now().toString().slice(-8)}`;
    try {
      await onSuccess(method, txnRef);
      onClose();
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md border border-[#E5E5E0] bg-[#FBFBF9] p-6">
        <div className="flex items-center justify-between border-b border-[#E5E5E0] pb-3">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#15803D]" />
            <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-[#121212]">
              StayGrid Secure Checkout
            </h3>
          </div>
          <button type="button" onClick={onClose} disabled={processing}>
            <X className="h-4 w-4 text-[#52524E]" />
          </button>
        </div>

        <div className="mt-4 border border-[#E5E5E0] bg-white p-3.5">
          <p className="text-[11px] text-[#52524E]">{title}</p>
          <p className="mt-0.5 text-xl font-bold text-[#121212]">{formatINR(amountInr)}</p>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setMethod("UPI")}
            className={`flex items-center justify-center gap-1.5 border py-2 text-xs font-semibold ${
              method === "UPI" ? "border-[#121212] bg-[#121212] text-white" : "border-[#E5E5E0] bg-white text-[#52524E]"
            }`}
          >
            <QrCode className="h-3.5 w-3.5" /> UPI
          </button>
          <button
            type="button"
            onClick={() => setMethod("CARD")}
            className={`flex items-center justify-center gap-1.5 border py-2 text-xs font-semibold ${
              method === "CARD" ? "border-[#121212] bg-[#121212] text-white" : "border-[#E5E5E0] bg-white text-[#52524E]"
            }`}
          >
            <CreditCard className="h-3.5 w-3.5" /> Card
          </button>
          <button
            type="button"
            onClick={() => setMethod("NET_BANKING")}
            className={`flex items-center justify-center gap-1.5 border py-2 text-xs font-semibold ${
              method === "NET_BANKING" ? "border-[#121212] bg-[#121212] text-white" : "border-[#E5E5E0] bg-white text-[#52524E]"
            }`}
          >
            <Landmark className="h-3.5 w-3.5" /> Bank
          </button>
        </div>

        <form onSubmit={(e) => void handlePay(e)} className="mt-4 space-y-3">
          {method === "UPI" && (
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                UPI ID (GPay / PhonePe / Paytm)
              </label>
              <input
                required
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                className="mt-1 w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs"
              />
            </div>
          )}

          {method === "CARD" && (
            <div className="space-y-2.5">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                  Card Number
                </label>
                <input
                  required
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  className="mt-1 w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  value={expiry}
                  onChange={(e) => setExpiry(e.target.value)}
                  placeholder="MM/YY"
                  className="border border-[#E5E5E0] bg-white px-3 py-2 text-xs"
                />
                <input
                  required
                  value={cvv}
                  onChange={(e) => setCvv(e.target.value)}
                  placeholder="CVV"
                  className="border border-[#E5E5E0] bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {method === "NET_BANKING" && (
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                Select Bank
              </label>
              <select
                value={bank}
                onChange={(e) => setBank(e.target.value)}
                className="mt-1 w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs"
              >
                <option>HDFC Bank</option>
                <option>ICICI Bank</option>
                <option>State Bank of India</option>
                <option>Axis Bank</option>
              </select>
            </div>
          )}

          <button
            type="submit"
            disabled={processing}
            className="flex w-full items-center justify-center gap-2 bg-[#15803D] py-3 text-xs font-semibold uppercase tracking-[0.08em] text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {processing ? "Authorizing Payment..." : `Pay ${formatINR(amountInr)} Securely`}
          </button>
        </form>
      </div>
    </div>
  );
}
