import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from "react";
import { isValidWelcomeDiscountCode, getWelcomeDiscountPercent } from "@/lib/welcomeDiscount";
import { isBfcmOfferActive } from "@/lib/bfcmCampaign";

export interface CartItem {
    id: string;
    name: string;
    price: number;
    originalPrice?: number;
    quantity: number;
    image?: string;
}

const VALID_DISCOUNTS: Record<string, number> = {
    "WELCOME10": 10,
    "BLOOM10": 10,
    "HWABELLE10": 10,
};

interface CartContextType {
    items: CartItem[];
    addItem: (item: Omit<CartItem, "quantity">) => void;
    removeItem: (id: string) => void;
    updateQuantity: (id: string, quantity: number) => void;
    clearCart: () => void;
    itemCount: number;
    totalPrice: number;
    discountCode: string | null;
    discountPercent: number;
    discountAmount: number;
    finalPrice: number;
    applyDiscountCode: (code: string) => { success: boolean; message: string };
    removeDiscountCode: () => void;
    isCartOpen: boolean;
    openCart: () => void;
    closeCart: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const STORAGE_KEY = "hwabelle-cart";
const DISCOUNT_STORAGE_KEY = "hwabelle-discount";

function loadCart(): CartItem[] {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (!stored) return [];
        const parsed: CartItem[] = JSON.parse(stored);
        return parsed.map((item) =>
            item.id === "flower-press-kit" && item.price === 34.99
                ? { ...item, price: 39.99, originalPrice: 49.99 }
                : item
        );
    } catch {
        return [];
    }
}

function loadDiscountCode(): string | null {
    try {
        const stored = localStorage.getItem(DISCOUNT_STORAGE_KEY);
        if (stored && isValidWelcomeDiscountCode(stored.trim().toUpperCase())) {
            return stored.trim().toUpperCase();
        }
        return null;
    } catch {
        return null;
    }
}

function saveCart(items: CartItem[]) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function CartProvider({ children }: { children: ReactNode }) {
    const [items, setItems] = useState<CartItem[]>(loadCart);
    const [discountCode, setDiscountCode] = useState<string | null>(loadDiscountCode);
    const [isCartOpen, setIsCartOpen] = useState(false);

    useEffect(() => {
        saveCart(items);
    }, [items]);

    useEffect(() => {
        if (discountCode) {
            localStorage.setItem(DISCOUNT_STORAGE_KEY, discountCode);
        } else {
            localStorage.removeItem(DISCOUNT_STORAGE_KEY);
        }
    }, [discountCode]);

    const addItem = useCallback((newItem: Omit<CartItem, "quantity">) => {
        setItems((prev) => {
            const existing = prev.find((item) => item.id === newItem.id);
            if (existing) {
                return prev.map((item) =>
                    item.id === newItem.id
                        ? { ...item, price: newItem.price, originalPrice: newItem.originalPrice, quantity: item.quantity + 1 }
                        : item
                );
            }
            return [...prev, { ...newItem, quantity: 1 }];
        });
        setIsCartOpen(true);
    }, []);

    const removeItem = useCallback((id: string) => {
        setItems((prev) => prev.filter((item) => item.id !== id));
    }, []);

    const updateQuantity = useCallback((id: string, quantity: number) => {
        if (quantity <= 0) {
            removeItem(id);
            return;
        }
        setItems((prev) =>
            prev.map((item) => (item.id === id ? { ...item, quantity } : item))
        );
    }, [removeItem]);

    const clearCart = useCallback(() => {
        setItems([]);
    }, []);

    const applyDiscountCode = useCallback((code: string): { success: boolean; message: string } => {
        const normalized = (code || "").trim().toUpperCase();
        if (!normalized) {
            return { success: false, message: "Please enter a discount code." };
        }
        const percent = getWelcomeDiscountPercent(normalized);
        if (percent > 0) {
            const onlyBfcmKit =
                isBfcmOfferActive() &&
                items.length > 0 &&
                items.every((item) => item.id === "flower-press-kit");
            if (onlyBfcmKit) {
                return {
                    success: false,
                    message: "20% Cyber Monday offer is already applied to the Flower Press Kit and cannot be combined with another promotional discount.",
                };
            }
            setDiscountCode(normalized);
            return { success: true, message: `${percent}% discount applied with code ${normalized}!` };
        }
        return { success: false, message: "Invalid discount code." };
    }, [items]);

    const removeDiscountCode = useCallback(() => {
        setDiscountCode(null);
    }, []);

    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
    const totalPrice = items.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0
    );

    const bfcmActive = isBfcmOfferActive();
    const rawDiscountPercent = discountCode ? getWelcomeDiscountPercent(discountCode) : 0;
    // During BFCM, the Flower Press Kit already carries the 20% offer ($39.99 off $49.99) and cannot stack with 10% welcome codes
    const eligibleSubtotal = items.reduce((sum, item) => {
        if (bfcmActive && item.id === "flower-press-kit") return sum;
        return sum + item.price * item.quantity;
    }, 0);
    const discountAmount = Number(((eligibleSubtotal * rawDiscountPercent) / 100).toFixed(2));
    const discountPercent = discountAmount > 0 ? rawDiscountPercent : 0;
    const finalPrice = Math.max(0, Number((totalPrice - discountAmount).toFixed(2)));

    return (
        <CartContext.Provider
            value={{
                items,
                addItem,
                removeItem,
                updateQuantity,
                clearCart,
                itemCount,
                totalPrice,
                discountCode,
                discountPercent,
                discountAmount,
                finalPrice,
                applyDiscountCode,
                removeDiscountCode,
                isCartOpen,
                openCart: () => setIsCartOpen(true),
                closeCart: () => setIsCartOpen(false),
            }}
        >
            {children}
        </CartContext.Provider>
    );
}

export function useCart() {
    const context = useContext(CartContext);
    if (!context) {
        throw new Error("useCart must be used within a CartProvider");
    }
    return context;
}
