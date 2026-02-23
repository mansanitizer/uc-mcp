
import { ucPost } from "./src/api.js";
import { createInterface } from "readline";
import { randomUUID } from "crypto";
import * as dotenv from 'dotenv';
dotenv.config();

// Default Constants (Bangalore / Insta Maids)
const DEFAULTS = {
    LAT: 12.96535990012173,
    LNG: 77.64026933897144,
    CITY: "city_bangalore_v2",
    CATEGORY: "insta_maids",
    ADDRESS_ID: "65f685434938760026ac1aa6",
    PLACE_ID: "ChIJ57Ni7BwUrjsRA2Lchct3nYk",
    USER_ID: "59252dedd8bcf00c55a36891"
};

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = (q: string) => new Promise<string>(r => rl.question(q, r));

async function main() {
    console.log("=== UC Interactive Booking Terminal ===");

    // 1. Setup
    const lat = DEFAULTS.LAT;
    const lng = DEFAULTS.LNG;
    const cityKey = DEFAULTS.CITY; // await ask(`City [${DEFAULTS.CITY}]: `) || DEFAULTS.CITY;
    const categoryKey = DEFAULTS.CATEGORY; // await ask(`Category [${DEFAULTS.CATEGORY}]: `) || DEFAULTS.CATEGORY;

    // Fresh session
    const freshSessionId = randomUUID();
    process.env.UC_SESSION_ID = freshSessionId;
    console.log(`\nUsing Session: ${freshSessionId}`);
    console.log(`Location: ${DEFAULTS.LAT}, ${DEFAULTS.LNG} (${cityKey})`);

    // 2. Initiate
    console.log("\n[1/5] Initiating Journey...");
    const init = await ucPost("growth/customerJourney/initiateJourney", {
        city_key: null, userId: DEFAULTS.USER_ID, cityKey: cityKey, countryKey: "IND",
        dataPoints: { coordinates: { lat, lng }, homescreenAddress: { addressId: DEFAULTS.ADDRESS_ID }, placeId: DEFAULTS.PLACE_ID },
        dimensions: { cityKey, coordinates: { lat, lng }, location: { lat, long: lng }, categoryKey },
        triggerSource: { details: {}, type: "category" }, userSegment: "repeat",
        firstFoldAnimations: [], addressBackground: { bgColor: "purple-60", secondaryBgColor: "white" },
        primaryFilterVisibility: true, numberOfFirstFoldImages_homescreen: 9, deeplinkParams: {}, isListing: false,
        utmContext: { utmMedium: "organic", utmSource: "google.com", userLanding: "homepage", userNew: 0 },
    }) as any;

    if (init.isError) { console.error("❌ Init Failed:", init.err_message); return; }
    const fjId = init.success.data.journeyConfig.sessionData.draftOrderId;
    const groupId = init.success.data.journeyConfig.sessionData.groupId;
    console.log(`✅ Started! Order ID: ${fjId}`);

    // 3. Add to Cart (Default 1 Hour Maid)
    console.log("\n[2/5] Adding '1 Hour Maid' to cart...");
    // TODO: In a real interactive terminal, we'd list packages here. For now, hardcoding the known working one.
    const cart = await ucPost("growth/customerJourney/updateJourney", {
        city_key: null, currentGroupId: groupId, fjId,
        updates: {
            type: "package", data: {
                packages: [{
                    id: 64420, quantity: 1,
                    variantOptions: [{
                        optionKey: "664be40c9a6e17cd1b14876045dee787", lineItemName: "1 hour",
                        variants: [{ variantId: 40615, quantity: 1 }], quantity: 1
                    }],
                    variants: [{ id: 40615, quantity: 1, duration: 60 }],
                    categoryKey, purpose: "instant",
                }], replaceExistingPackages: true,
            }
        },
    }) as any;
    if (cart.isError) { console.error("❌ Add to Cart Failed:", cart.err_message); return; }
    console.log("✅ Cart Updated");

    // 4. Checkout
    console.log("\n[3/5] Loading Checkout...");
    const next = await ucPost("growth/customerJourney/getNextGroup", { draftOrderId: fjId, currentGroupId: groupId, cityKey }) as any;
    const checkoutGroupId = next.success.data.data.id;
    const load = await ucPost("growth/customerJourney/loadGroup", {
        draftOrderId: fjId, currentGroupId: checkoutGroupId, cityKey, navigationStack: [groupId],
    }) as any;
    const slotPrefetch = load.success?.data?.dataStore?.slotScreenPrefetch?.loaderAction?.data;
    const hubId = slotPrefetch?.lineItems?.created?.lineItems?.[0]?.dimensions?.spatial?.hub?.id ?? "6913529376f3e40026038954";
    console.log(`✅ Loaded Checkout (Hub ID: ${hubId})`);

    // 5. Select Slot
    console.log("\n[4/5] Fetching Available Slots...");

    const slotPayload = {
        city_key: null,
        city: cityKey,
        customerCategoryKey: categoryKey,
        draftOrderId: slotPrefetch.draftOrderId,
        groupId: slotPrefetch.groupId,
        action: "createNewRequest", // Correct key matches curl, not slotPrefetch.slotSelectionAction
        isSlotValidationRequired: false,
        isScheduleBlockSelected: true // Requesting scheduled slots
    };
    console.log("Debug: Slot Payload:", JSON.stringify(slotPayload, null, 2));

    const slotPage = await ucPost(
        "marketplace/capacityOrionPL/customerFacing/getCheckoutJourneySlotPage",
        slotPayload
    ) as any;

    if (slotPage.isError) {
        console.error("❌ Failed to fetch slots:", slotPage.err_message);
        // Fallback to manual entry if fetch fails
    } else {
        const slots: any[] = [];
        if (!slotPage.isError) {
            console.log("✅ Slots Fetched!");
            const dataStore = slotPage.success?.data?.dataStore || {};
            const seenSlots = new Set();

            for (const key in dataStore) {
                // Traverse all keys to find time_selectors, usually in slotGridRow*
                if (key.startsWith("slotGridRow")) {
                    const row = dataStore[key];
                    const items = row?.data?.items || [];
                    items.forEach((item: any) => {
                        const timeSelector = item?.adsTextStack?.items?.find((i: any) => i.type === "time_selector");
                        if (timeSelector) {
                            const slotData = timeSelector.data?.onTapAction?.data;
                            // Check availability (some might be disabled/unselectable, but usually TAP action implies selectability if valid)
                            // The dump showed "unselected" state for available slots.
                            if (slotData && !seenSlots.has(slotData.slotId)) {
                                slots.push(slotData);
                                seenSlots.add(slotData.slotId);
                            }
                        }
                    });
                }
            }
        }

        let selectedSlotData: any = null;

        if (slots.length > 0) {
            console.log("\nAvailable Slots:");
            slots.forEach((s, idx) => {
                console.log(`${idx + 1}. ${s.bookingTimeString} (ID: ${s.slotId})`);
            });
            const choice = await ask(`Select Slot [1]: `) || "1";
            const idx = parseInt(choice) - 1;
            if (slots[idx]) {
                selectedSlotData = slots[idx];
                console.log(`Selected: ${selectedSlotData.bookingTimeString}`);
            }
        } else {
            console.log("No slots found in response (or parsing failed). Falling back to manual entry.");
        }

        console.log("1. Instant (ASAP - ~45 mins from now)");
        console.log("2. Scheduled (Specify time / Use Selected)");
        const slotChoice = await ask(selectedSlotData ? "Choice [2]: " : "Choice [1]: ") || (selectedSlotData ? "2" : "1");

        let bookingTimeStrategy = "instant_flexible";
        let filterStrategy = "instant";
        let startTimeIso = "";
        let endTimeIso = "";

        const now = new Date();
        if (slotChoice === "2") {
            if (selectedSlotData) {
                // Use the data from the fetched slot
                bookingTimeStrategy = selectedSlotData.bookingTimeStrategy || "fixed"; // Usually "fixed"
                filterStrategy = selectedSlotData.filterStrategy || "general";
                startTimeIso = selectedSlotData.bookingTime; // or slotStartTime
                endTimeIso = selectedSlotData.bookingEndTime; // For fixed slots, start often == end or is singular point

                // If the API expects a duration added to end time, we might need to adjust, 
                // but usually for "fixed" strategy, we send back exactly what we got (or start + duration).
                // Example dump: bookingTime: T02:30, bookingEndTime: T02:30. 
                // Let's rely on updateSlot using these exact values or calculating if needed.
            } else {
                bookingTimeStrategy = "SPECIFIC_TIME";
                filterStrategy = "general";

                console.log("Enter start time (YYYY-MM-DDTHH:mm:ss) OR +Hours (e.g. 2, 2.5)");
                const timeInput = await ask("Time: ");

                if (timeInput.includes("T")) {
                    startTimeIso = new Date(timeInput).toISOString();
                } else {
                    const hoursToAdd = parseFloat(timeInput) || 2;
                    const target = new Date(now.getTime() + hoursToAdd * 60 * 60 * 1000);
                    target.setMinutes(Math.ceil(target.getMinutes() / 15) * 15, 0, 0);
                    startTimeIso = target.toISOString();
                }
                endTimeIso = new Date(new Date(startTimeIso).getTime() + 60 * 60 * 1000).toISOString();
            }
        } else {
            // Instant: 45 mins from now, rounded to next 15
            const start = new Date(now.getTime() + 45 * 60 * 1000);
            start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15, 0, 0);
            startTimeIso = start.toISOString();
            endTimeIso = new Date(start.getTime() + 45 * 60 * 1000).toISOString();
        }

        console.log(`Requesting Slot: ${startTimeIso}`);

        const slotBody: any = {
            city_key: null, draftOrderId: fjId, groupId: checkoutGroupId,
            categoryWiseBookingDetails: [{
                slotDetails: {
                    bookingStartTime: startTimeIso,
                    bookingEndTime: endTimeIso,
                    bookingTimeStrategy, // "fixed" or "SPECIFIC_TIME" or "instant_flexible"
                    hubId,
                    preferredProvider: { id: "uc_assist", name: "Urban Company Auto-Assign" },
                    filterStrategy: filterStrategy === "instant" ? "instant" : null, // "general" or null?
                },
                categoryKey,
            }],
        };

        if (slotChoice === "1") {
            slotBody.categoryWiseBookingDetails[0].slotDetails.flexibleSlotDetails = {
                startTime: startTimeIso,
                endTime: endTimeIso
            };
            // For instant, updateSlot usually expects bookingStart/End to be the window? 
            // Re-using known working logic:
            slotBody.categoryWiseBookingDetails[0].slotDetails.bookingEndTime = endTimeIso;
            slotBody.categoryWiseBookingDetails[0].slotDetails.bookingStartTime = startTimeIso;
        } else {
            // Scheduled
            slotBody.categoryWiseBookingDetails[0].slotDetails.bookingEndTime = startTimeIso; // Start=End often implies the "Slot" identifier
            slotBody.categoryWiseBookingDetails[0].slotDetails.flexibleSlotDetails = null;
        }

        const slot = await ucPost("growth/customerJourney/updateSlot", slotBody) as any;
        if (slot.isError || slot.success?.data?.isJourneyError) {
            console.error("❌ Slot Failed:", slot.err_message || slot.success?.data?.journeyErrorType);
            return;
        }

        // Extract amount
        let amount = 0;
        const ds = slot.success?.data?.dataStore ?? {};
        for (const [, v] of Object.entries(ds)) {
            const val = v as any;
            if (val?.checkoutOrderFlowData?.payment?.amount) {
                amount = val.checkoutOrderFlowData.payment.amount;
                break;
            }
        }
        console.log(`✅ Slot Secured! Payable Amount: ₹${amount}`);

        // 6. Payment
        console.log("\n[5/5] Payment");

        const paymentOptions = await ucPost("monet/customers/getPaymentOptionsScreen", {
            city_key: null, customer: { id: "", eligibilityDetails: {} }, location: { city: cityKey },
            payment: { flow: "CUSTOMER_SELLING_JOURNEY", flowId: fjId, amount },
            emiDetails: { isApplicable: false }, areUCCreditsApplied: false,
            categoryKey, categoryKeys: [categoryKey], journeyDetails: { id: fjId, type: "REGULAR" },
            amountToRedeemUcCreditsOn: amount, skipCache: false, sourceFlow: "preRequest", ucCreditsToBeApplied: 0,
        }) as any;

        const savedInstruments = paymentOptions.success?.data?.data?.savedPaymentInstruments || [];
        const savedUpis = savedInstruments.filter((i: any) => i.paymentMethodType === "UPI_COLLECT");

        console.log("Payment Options:");
        savedUpis.forEach((u: any, idx: number) => {
            console.log(`${idx + 1}. Saved VPA: ${u.paymentMethod}`);
        });
        console.log(`${savedUpis.length + 1}. Enter new VPA`);

        const payChoice = await ask(`Choice [1]: `) || "1";
        let selectedVpa = "";
        let isSaved = false;

        if (parseInt(payChoice) <= savedUpis.length) {
            selectedVpa = savedUpis[parseInt(payChoice) - 1].paymentMethod;
            isSaved = true;
        } else {
            selectedVpa = await ask("Enter UPI VPA (e.g. user@okaxis): ");
            if (!selectedVpa) selectedVpa = process.env.UC_UPI_VPA || "";
        }

        if (!selectedVpa) {
            console.error("❌ No VPA provided.");
            return;
        }

        console.log(`\nRequested Payment from: ${selectedVpa} for ₹${amount}`);
        const confirm = await ask("Confirm? (Y/n): ");
        if (confirm.toLowerCase() === "n") return;

        // Get Gateway ID
        const options = paymentOptions.success?.data?.data?.paymentOptions || [];
        const upiOption = options.find((o: any) => o.paymentMethodType === "UPI_COLLECT");
        const gatewayId = upiOption?.gatewayId || 22;

        const pay = await ucPost("growth/customerJourney/initiateCheckoutOrder", {
            city_key: null,
            journeyDetails: { id: fjId, type: "REGULAR" },
            initiatePaymentPayload: {
                isSystemInitiated: false, isPayLaterSelected: false,
                sourceBreakup: [{ mode: "ONLINE", amount }],
                onlinePaymentInfo: {
                    gatewayId, paymentMethodType: "UPI_COLLECT", paymentMethod: selectedVpa,
                    saveInstrument: true, isSavedInstrument: false, // Force false to be safe? Or use isSaved? 
                    // Let's use isSaved if the user picked a saved one, BUT sometimes re-verifying is safer.
                    // User requested: "Juspay payments properly" - forcing isSavedInstrument: false often helps trigger the SDK flow correctly request-side.
                    // Let's stick to isSavedInstrument: false for now unless reliability fails.
                    additionalParams: { "display_name": "Urban Company", "remarks": "Interactive Booking" }
                },
            },
        }) as any;

        if (pay.success?.data?.isJourneyError) {
            console.error("❌ Payment Failed (Journey Error):", pay.success.data.journeyErrorType);

            if (pay.success.data.journeyErrorType === "slot_expiry_error") {
                console.log("💡 Tip: The slot expired. Try running again and selecting a slot further in the future.");
            }
            return;
        }
        if (pay.isError) {
            console.error("❌ Payment Failed (API Error):", pay.err_message);
            return;
        }

        const pd = pay.success?.data?.paymentDetails;
        console.log("\n========================================");
        console.log(`✅ Payment Initiated! Status: ${pd?.status}`);
        console.log(`Txn ID: ${pd?.vendorTransactionInfo?.processPaymentViaSDKParams?.vendorTransactionId}`);
        console.log("👉 CHECK YOUR UPI APP NOW");
        console.log("========================================");

        rl.close();
        process.exit(0);
    }
}

main().catch(console.error);
