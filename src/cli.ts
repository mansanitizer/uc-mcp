
import { ucPost } from "./api.js";
import { createInterface } from "readline";
import { randomUUID } from "crypto";
import * as dotenv from 'dotenv';
dotenv.config();

const DEFAULTS = {
    lat: 12.96535990012173,
    lng: 77.64026933897144,
    cityKey: "city_bangalore_v2",
    categoryKey: "insta_maids",
    addressId: "65f685434938760026ac1aa6",
    placeId: "ChIJ57Ni7BwUrjsRA2Lchct3nYk",
    userId: "59252dedd8bcf00c55a36891"
};

const rl = createInterface({ input: process.stdin, output: process.stdout });
const log = (step: string, msg: string) => console.log(`\x1b[32m[${step}]\x1b[0m ${msg}`);
const error = (msg: string) => console.error(`\x1b[31m❌ ${msg}\x1b[0m`);

async function main() {
    process.env.UC_SESSION_ID = randomUUID();
    console.log("\n🚀 Urban Company CLI - Final Polish 🚀\n");

    log("STEP 1", "Initiating...");
    const init = await ucPost("growth/customerJourney/initiateJourney", {
        city_key: null, userId: DEFAULTS.userId, cityKey: DEFAULTS.cityKey, countryKey: "IND",
        dataPoints: { coordinates: { lat: DEFAULTS.lat, lng: DEFAULTS.lng }, homescreenAddress: { addressId: DEFAULTS.addressId }, placeId: DEFAULTS.placeId },
        dimensions: { cityKey: DEFAULTS.cityKey, coordinates: { lat: DEFAULTS.lat, lng: DEFAULTS.lng }, location: { lat: DEFAULTS.lat, long: DEFAULTS.lng }, categoryKey: DEFAULTS.categoryKey },
        triggerSource: { type: "category" }, userSegment: "repeat",
    }) as any;

    const draftOrderId = init.success.data.journeyConfig.sessionData.draftOrderId;
    const groupId = init.success.data.journeyConfig.sessionData.groupId;

    log("STEP 2", "Updating Journey...");
    await ucPost("growth/customerJourney/updateJourney", {
        fjId: draftOrderId, currentGroupId: groupId, updates: {
            type: "package", data: {
                packages: [{
                    id: 64420, quantity: 1, variantOptions: [{ optionKey: "664be40c9a6e17cd1b14876045dee787", lineItemName: "1 hour", variants: [{ variantId: 40615, quantity: 1 }], quantity: 1 }],
                    variants: [{ id: 40615, quantity: 1, duration: 60 }], categoryKey: DEFAULTS.categoryKey, purpose: "instant",
                }], replaceExistingPackages: true
            }
        },
    });

    const nextG = await ucPost("growth/customerJourney/getNextGroup", { draftOrderId, currentGroupId: groupId, cityKey: DEFAULTS.cityKey }) as any;
    const checkoutG = nextG.success.data.data.id;
    const loadG = await ucPost("growth/customerJourney/loadGroup", { draftOrderId, currentGroupId: checkoutG, cityKey: DEFAULTS.cityKey, navigationStack: [groupId] }) as any;

    const hubId = loadG.success.data.dataStore?.slotScreenPrefetch?.loaderAction?.data?.lineItems?.created?.lineItems?.[0]?.dimensions?.spatial?.hub?.id || "6913529376f3e40026038954";
    const now = new Date();
    const start = new Date(now.getTime() + 45 * 60 * 1000);
    start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15, 0, 0);
    const startTimeIso = start.toISOString();

    log("STEP 3", "Setting Slot...");
    const slotRes = await ucPost("growth/customerJourney/updateSlot", {
        draftOrderId, groupId: checkoutG,
        categoryWiseBookingDetails: [{
            categoryKey: DEFAULTS.categoryKey, slotDetails: {
                bookingStartTime: startTimeIso, bookingEndTime: startTimeIso, bookingTimeStrategy: "instant_flexible", filterStrategy: "instant", hubId,
                flexibleSlotDetails: { startTime: new Date(now.getTime() + 5 * 60 * 1000).toISOString(), endTime: startTimeIso },
                preferredProvider: { id: "uc_assist", name: "Urban Company Auto-Assign" },
            }
        }],
    }) as any;

    const amount = slotRes.success?.data?.updatedWidgetDataStore?.payableAmount || 111;

    log("STEP 4", "Getting Payment Options...");
    const pOpts = await ucPost("monet/customers/getPaymentOptionsScreen", {
        customer: { id: DEFAULTS.userId }, location: { city: DEFAULTS.cityKey }, payment: { flow: "CUSTOMER_SELLING_JOURNEY", flowId: draftOrderId, amount },
        categoryKey: DEFAULTS.categoryKey, journeyDetails: { id: draftOrderId, type: "REGULAR" }, amountToRedeemUcCreditsOn: amount,
    }) as any;

    const vpa = "7378666101@ptaxis";
    const vpaH = "ptaxis";
    const supi = (pOpts.success?.data?.data?.savedPaymentInstruments || []).find((i: any) => i.paymentMethod === vpa);

    log("STEP 5", `Finalizing Order (₹${amount})...`);
    const pay = await ucPost("growth/customerJourney/initiateCheckoutOrder", {
        city_key: null,
        journeyDetails: { id: draftOrderId, type: "REGULAR" },
        initiatePaymentPayload: {
            isSystemInitiated: false,
            isPayLaterSelected: false,
            sourceBreakup: [{ mode: "ONLINE", amount }],
            onlinePaymentInfo: {
                gatewayId: 22, paymentMethodType: "UPI_COLLECT", paymentMethod: vpaH,
                saveInstrument: true, isSavedInstrument: !!supi
            },
            additionalParams: { "display_name": "Urban Company", "remarks": "CLI Booking" }
        },
    }) as any;

    if (pay.success?.data?.isJourneyError) {
        error(`Order Error: ${pay.success.data.journeyErrorType}`);
        return;
    }

    const tid = pay.success?.data?.paymentDetails?.vendorTransactionInfo?.processPaymentViaSDKParams?.vendorTransactionId;
    if (!tid) { error("Transaction ID delivery failed."); return; }

    log("STEP 6", `Juspay Callback for ${tid}`);
    await fetch("https://api.juspay.in/txns", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "Origin": "https://www.urbancompany.com" },
        body: new URLSearchParams({ order_id: tid, merchant_id: "urbanclap", payment_method: "UPI", txn_type: "UPI_COLLECT", upi_vpa: vpa })
    });

    log("SUCCESS", "Done! APPROVE ON YOUR UPI APP.");
    rl.close();
}

main().catch(console.error);
