
import { ucPost } from "./api.js";
import { createInterface } from "readline";
import { randomUUID } from "crypto";
import * as dotenv from 'dotenv';
dotenv.config();

// Configuration Interface
interface Config {
    lat: number;
    lng: number;
    cityKey: string;
    categoryKey: string;
    addressId: string;
    placeId: string;
    userId: string;
}

interface PackageOption {
    id: number;
    name: string;
    duration: number;
    purpose: string;
    variantId: number;
    optionKey: string;
    raw: any;
}

// Default Configuration (Bangalore / Insta Maids)
const DEFAULTS: Config = {
    lat: 12.96535990012173,
    lng: 77.64026933897144,
    cityKey: "city_bangalore_v2",
    categoryKey: "insta_maids",
    addressId: "65f685434938760026ac1aa6",
    placeId: "ChIJ57Ni7BwUrjsRA2Lchct3nYk",
    userId: "59252dedd8bcf00c55a36891" // Default user for testing
};

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = (q: string) => new Promise<string>(r => rl.question(`\x1b[36m${q}\x1b[0m`, r));

function log(step: string, msg: string) {
    console.log(`\x1b[32m[${step}]\x1b[0m ${msg}`);
}

function error(msg: string) {
    console.error(`\x1b[31m❌ ${msg}\x1b[0m`);
}

function extractPackages(data: any): PackageOption[] {
    const packages: PackageOption[] = [];
    const dataStore = data?.dataStore || {};

    const scan = (obj: any, props?: any) => {
        if (!obj || typeof obj !== 'object') return;

        // Check for package updates in toggleAction
        if (obj.type === 'Cart/BookCartItem' && obj.data?.updates?.data?.packages) {
            const pkgs = obj.data.updates.data.packages;
            pkgs.forEach((p: any) => {
                const variant = p.variants?.[0]; // Assume first variant
                const variantOption = p.variantOptions?.[0]; // Assume first option

                if (variant && variantOption) {
                    // Try to find name from variantOptions or props
                    let name = variantOption.lineItemName || `${variant.duration} mins`;

                    // If props has price/name, we might want it, but for now stick to payload data

                    packages.push({
                        id: p.id,
                        name: name,
                        duration: variant.duration,
                        purpose: p.purpose || "instant",
                        variantId: variant.id || variant.variantId,
                        optionKey: variantOption.optionKey,
                        raw: p
                    });
                }
            });
        }

        // Recursively scan
        // If this object has 'toggleAction', scan it
        if (obj.toggleAction) scan(obj.toggleAction);

        // Use 'refs' to find props which might contain the toggleAction
        if (obj.refs) {
            for (const key in obj.refs) {
                const ref = obj.refs[key];
                if (ref.props) scan(ref.props);
            }
        }

        // Props scan
        if (obj.props) scan(obj.props);

        // General keys scan (careful of infinite loops if circular, but JSON usually isn't)
        // Optimization: Only scan interesting keys or arrays
        if (Array.isArray(obj)) {
            obj.forEach(x => scan(x));
        } else {
            // For dataStore widgets
            if (obj.items) scan(obj.items);
            if (obj.data) scan(obj.data);
        }
    };

    // Scan the whole dataStore to be safe
    for (const key in dataStore) {
        scan(dataStore[key]);
    }

    // Deduplicate
    const unique = new Map();
    const result: PackageOption[] = [];
    packages.forEach(p => {
        const key = `${p.id}_${p.variantId}`;
        if (!unique.has(key)) {
            unique.set(key, true);
            result.push(p);
        }
    });

    return result.sort((a, b) => a.duration - b.duration);
}

async function main() {
    console.log("\n🚀 \x1b[1mUrban Company Interactive Terminal Booking\x1b[0m 🚀\n");

    // 1. Setup Configuration
    let config = { ...DEFAULTS };

    const mode = await ask("Press ENTER for default config (Bangalore/Maids) or type 'custom': ");
    if (mode.trim().toLowerCase() === 'custom') {
        config.cityKey = await ask(`City Key [${DEFAULTS.cityKey}]: `) || DEFAULTS.cityKey;
        config.categoryKey = await ask(`Category Key [${DEFAULTS.categoryKey}]: `) || DEFAULTS.categoryKey;
        // Could ask for Lat/Lng but that's tedious, assume defaults or env vars for now
    }

    // Generate Session
    const sessionId = randomUUID();
    process.env.UC_SESSION_ID = sessionId;
    log("SETUP", `Session ID: ${sessionId}`);
    log("SETUP", `Location: ${config.cityKey} (${config.lat}, ${config.lng})`);

    // 2. Initiate Journey
    log("STEP 1", "Initiating Customer Journey...");
    const initPayload = {
        city_key: null,
        userId: config.userId,
        cityKey: config.cityKey,
        countryKey: "IND",
        dataPoints: {
            coordinates: { lat: config.lat, lng: config.lng },
            homescreenAddress: { addressId: config.addressId },
            placeId: config.placeId
        },
        dimensions: {
            cityKey: config.cityKey,
            coordinates: { lat: config.lat, lng: config.lng },
            location: { lat: config.lat, long: config.lng },
            categoryKey: config.categoryKey
        },
        triggerSource: { details: {}, type: "category" },
        userSegment: "repeat",
        firstFoldAnimations: [],
        addressBackground: { bgColor: "purple-60", secondaryBgColor: "white" },
        primaryFilterVisibility: true,
        numberOfFirstFoldImages_homescreen: 9,
        deeplinkParams: {},
        isListing: false,
        utmContext: { utmMedium: "organic", utmSource: "google.com", userLanding: "homepage", userNew: 0 },
    };

    const init = await ucPost("growth/customerJourney/initiateJourney", initPayload) as any;
    if (init.isError) { error(`Init Failed: ${init.err_message}`); return; }

    const sessionData = init.success?.data?.journeyConfig?.sessionData;
    if (!sessionData) { error("No session data in initiate response"); return; }

    const draftOrderId = sessionData.draftOrderId;
    const groupId = sessionData.groupId;
    log("STEP 1", `Journey Started! Draft Order ID: ${draftOrderId}`);

    // 3. Dynamic Package Selection
    log("STEP 2", "Fetching Packages...");
    const availablePackages = extractPackages(init.success?.data);

    if (availablePackages.length === 0) {
        error("No packages found in Init response. Using fallback hardcoded package.");
        // Fallback logic could go here, or just fail
        // For now, let's manually push the hardcoded one if none found
        availablePackages.push({
            id: 64420, name: "1 hour (Fallback)", duration: 60, purpose: "instant",
            variantId: 40615, optionKey: "664be40c9a6e17cd1b14876045dee787", raw: {}
        });
    }

    console.log("\n📦 \x1b[1mAvailable Packages:\x1b[0m");
    availablePackages.forEach((p, i) => {
        console.log(`${i + 1}. ${p.name} (${p.duration} mins) - ${p.purpose}`);
    });

    const pkgChoice = await ask("Select Package [1]: ") || "1";
    const selectedPkg = availablePackages[parseInt(pkgChoice) - 1] || availablePackages[0];

    log("STEP 2", `Adding '${selectedPkg.name}' to cart...`);

    // Construct payload dynamically based on selected package
    // We need to adhere to the structure expected by updateJourney
    const pkgData = selectedPkg.raw.id ? selectedPkg.raw : {
        // Fallback structure reconstruction if 'raw' was empty (fallback case)
        id: selectedPkg.id,
        quantity: 1,
        variantOptions: [{
            optionKey: selectedPkg.optionKey,
            lineItemName: selectedPkg.name,
            variants: [{ variantId: selectedPkg.variantId, quantity: 1 }],
            quantity: 1
        }],
        variants: [{ id: selectedPkg.variantId, quantity: 1, duration: selectedPkg.duration }],
        categoryKey: config.categoryKey,
        purpose: selectedPkg.purpose,
    };

    // Ensure categoryKey is set correctly (sometimes missing in raw)
    pkgData.categoryKey = config.categoryKey;

    const cartPayload = {
        city_key: null,
        currentGroupId: groupId,
        fjId: draftOrderId,
        updates: {
            type: "package",
            data: {
                packages: [pkgData],
                replaceExistingPackages: true,
            }
        },
    };

    const cart = await ucPost("growth/customerJourney/updateJourney", cartPayload) as any;
    if (cart.isError) { error(`Add to Cart Failed: ${cart.err_message}`); return; }
    log("STEP 2", "Cart Updated Successfully");

    // 4. Checkout & Slot Logic
    log("STEP 3", "Loading Checkout Group...");
    const nextGroup = await ucPost("growth/customerJourney/getNextGroup", {
        draftOrderId, currentGroupId: groupId, cityKey: config.cityKey
    }) as any;

    if (nextGroup.isError) { error(`GetNextGroup Failed: ${nextGroup.err_message}`); return; }
    const checkoutGroupId = nextGroup.success.data.data.id;

    const loadGroup = await ucPost("growth/customerJourney/loadGroup", {
        draftOrderId, currentGroupId: checkoutGroupId, cityKey: config.cityKey, navigationStack: [groupId],
    }) as any;

    if (loadGroup.isError) { error(`LoadGroup Failed: ${loadGroup.err_message}`); return; }

    // Prefetch slot data to get Hub ID
    const slotPrefetch = loadGroup.success?.data?.dataStore?.slotScreenPrefetch?.loaderAction?.data;
    const hubId = slotPrefetch?.lineItems?.created?.lineItems?.[0]?.dimensions?.spatial?.hub?.id ?? "6913529376f3e40026038954";
    log("STEP 3", `Checkout Loaded. Hub ID: ${hubId}`);

    // Slot Selection
    console.log("\n🕒 \x1b[1mSelect Slot Type:\x1b[0m");
    console.log("1. Instant (ASAP - ~45 mins from now)");
    console.log("2. Scheduled (Select a time slot)");

    const slotChoice = await ask("Choice [1]: ") || "1";
    let startTimeIso = "";
    let endTimeIso = "";
    let bookingTimeStrategy = "instant_flexible";
    let filterStrategy: string | null = "instant";

    const now = new Date();

    if (slotChoice === "2") {
        log("STEP 3b", "Fetching Available Slots...");

        // Construct a more complete payload for getCheckoutJourneySlotPage
        // We need to mirror what likely comes from the 'slotScreenPrefetch' or the actual request the web client makes.
        // The previous error was 500, often meaning missing fields.
        // Often 'city' and 'customerCategoryKey' are standard, but maybe it needs 'fetchCategorySlotDetails'.

        // Payload matched from known working traces
        const getSlotsPayload = {
            city: config.cityKey,
            cityKey: config.cityKey,
            customerCategoryKey: config.categoryKey,
            countryKey: "IND",
            draftOrderId,
            groupId: checkoutGroupId,
            location: { lat: config.lat, lng: config.lng }, // Required for slot distance filtering
            fetchCategorySlotDetails: [{
                categoryCode: config.categoryKey,
                hubId, // Required for inventory lookup
                productIds: []
            }]
        };

        const slotsResponse = await ucPost("marketplace/capacityOrionPL/customerFacing/getCheckoutJourneySlotPage", getSlotsPayload) as any;

        if (slotsResponse.isError) {
            error(`GetSlots Failed: ${slotsResponse.err_message}`);
            // Fallback manual entry
            console.log("⚠️  Could not fetch slots. Reverting to manual entry.");
            console.log("Enter start time as '+Hours' (e.g., 2, 2.5) or ISO String");
            const timeInput = await ask("Time: ");
            if (timeInput.includes("T")) {
                startTimeIso = new Date(timeInput).toISOString();
            } else {
                const hoursToAdd = parseFloat(timeInput) || 2;
                const target = new Date(now.getTime() + hoursToAdd * 60 * 60 * 1000);
                target.setMinutes(Math.ceil(target.getMinutes() / 15) * 15, 0, 0);
                startTimeIso = target.toISOString();
            }
            endTimeIso = startTimeIso; // For specific time, usually start=end identifier
            bookingTimeStrategy = "SPECIFIC_TIME";
            filterStrategy = "general";
        } else {
            // Parse and Display Slots
            const data = slotsResponse.success?.data || {};
            // Structure usually contains presentDays and otherDays
            const days = [...(data.presentDays || []), ...(data.otherDays || [])];

            if (days.length === 0) {
                error("No slots found in response.");
                // Dump response for debugging
                const fs = await import("fs");
                fs.writeFileSync("/tmp/uc-slots-debug.json", JSON.stringify(slotsResponse, null, 2));
                console.log("Debug info written to /tmp/uc-slots-debug.json");
                return;
            }

            console.log("\n📅 \x1b[1mAvailable Dates:\x1b[0m");
            days.slice(0, 5).forEach((d: any, idx: number) => {
                console.log(`${idx + 1}. ${d.displayText} (${d.date})`);
            });

            const dateIdx = parseInt(await ask("Select Date [1]: ") || "1") - 1;
            const selectedDay = days[dateIdx];
            if (!selectedDay) { error("Invalid Date"); return; }

            // Filter available slots
            // Sometimes slots are in 'slots' array, checked via availability
            const availableSlots = (selectedDay.slots || []).filter((s: any) => s.available);

            if (availableSlots.length === 0) {
                error("No available slots for this date.");
                return;
            }

            console.log(`\n⏰ \x1b[1mSlots for ${selectedDay.displayText}:\x1b[0m`);

            // Chunk slots display
            availableSlots.forEach((s: any, idx: number) => {
                const timeStr = new Date(s.slotTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                process.stdout.write(`${idx + 1}. ${timeStr}\t`);
                if ((idx + 1) % 4 === 0) console.log("");
            });
            console.log("");

            const slotIdx = parseInt(await ask("Select Slot [1]: ") || "1") - 1;
            const selectedSlot = availableSlots[slotIdx];
            if (!selectedSlot) { error("Invalid Slot"); return; }

            startTimeIso = selectedSlot.slotTime;
            // For SPECIFIC_TIME, use start time as end time for the slot identifier unless duration is required.
            // Some trace logs show bookingEndTime matches bookingStartTime for SPECIFIC_TIME.
            endTimeIso = startTimeIso;

            bookingTimeStrategy = "SPECIFIC_TIME";
            filterStrategy = "general";
        }

    } else {
        // Instant logic
        const start = new Date(now.getTime() + 45 * 60 * 1000); // 45 mins from now
        start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15, 0, 0);
        startTimeIso = start.toISOString();
        endTimeIso = new Date(start.getTime() + 45 * 60 * 1000).toISOString(); // Flexible window end
    }

    const slotPayload: any = {
        city_key: null,
        draftOrderId,
        groupId: checkoutGroupId,
        categoryWiseBookingDetails: [{
            slotDetails: {
                bookingStartTime: startTimeIso,
                bookingEndTime: slotChoice === "1" ? new Date(new Date(startTimeIso).getTime() + 45 * 60 * 1000).toISOString() : startTimeIso,
                bookingTimeStrategy,
                hubId,
                preferredProvider: { id: "uc_assist", name: "Urban Company Auto-Assign" },
                filterStrategy,
                flexibleSlotDetails: slotChoice === "1" ? { startTime: startTimeIso, endTime: endTimeIso } : null
            },
            categoryKey: config.categoryKey,
        }],
    };

    if (slotChoice !== "1") {
        // Scheduled specific logic overrides
        slotPayload.categoryWiseBookingDetails[0].slotDetails.bookingEndTime = startTimeIso;
    }

    log("STEP 4", `Requesting Slot: ${startTimeIso}`);
    const slotUpdate = await ucPost("growth/customerJourney/updateSlot", slotPayload) as any;

    if (slotUpdate.isError || slotUpdate.success?.data?.isJourneyError) {
        error(`Slot Selection Failed: ${slotUpdate.err_message || slotUpdate.success?.data?.journeyErrorType}`);
        // Dump error response 
        const fs = await import("fs");
        fs.writeFileSync("/tmp/uc-slot-error.json", JSON.stringify(slotUpdate, null, 2));
        console.log("Detailed error written to /tmp/uc-slot-error.json");
        return;
    }

    // Extract Payable Amount safely
    let amount = 0;
    const ds = slotUpdate.success?.data?.dataStore ?? {};
    for (const key in ds) {
        const val = ds[key] as any;
        if (val?.checkoutOrderFlowData?.payment?.amount) {
            amount = val.checkoutOrderFlowData.payment.amount;
            break;
        }
    }

    log("STEP 4", `Slot Secured! Payable Amount: ₹${amount}`);

    // 5. Payment Options
    console.log("\n💳 \x1b[1mPayment:\x1b[0m");
    const paymentOpts = await ucPost("monet/customers/getPaymentOptionsScreen", {
        city_key: null,
        customer: { id: "", eligibilityDetails: {} },
        location: { city: config.cityKey },
        payment: { flow: "CUSTOMER_SELLING_JOURNEY", flowId: draftOrderId, amount },
        emiDetails: { isApplicable: false },
        areUCCreditsApplied: false,
        categoryKey: config.categoryKey,
        categoryKeys: [config.categoryKey],
        journeyDetails: { id: draftOrderId, type: "REGULAR" },
        amountToRedeemUcCreditsOn: amount,
        skipCache: false,
        sourceFlow: "preRequest",
        ucCreditsToBeApplied: 0,
    }) as any;

    const savedInstruments = paymentOpts.success?.data?.data?.savedPaymentInstruments || [];
    const savedUpis = savedInstruments.filter((i: any) => i.paymentMethodType === "UPI_COLLECT");

    console.log(`Select Payment Method:`);
    savedUpis.forEach((u: any, idx: number) => {
        console.log(`${idx + 1}. Saved VPA: \x1b[33m${u.paymentMethod}\x1b[0m`);
    });
    console.log(`${savedUpis.length + 1}. Enter New VPA`);

    const payChoice = await ask("Choice [1]: ") || "1";
    let selectedVpa = "";
    let isSaved = false;

    if (parseInt(payChoice) <= savedUpis.length) {
        selectedVpa = savedUpis[parseInt(payChoice) - 1].paymentMethod;
        isSaved = true;
    } else {
        selectedVpa = await ask("Enter UPI VPA (e.g. user@okaxis): ");
        if (!selectedVpa) selectedVpa = process.env.UC_UPI_VPA || "";
    }

    if (!selectedVpa) { error("No VPA provided. Aborting payment."); return; }

    console.log(`\n\x1b[1mConfirm Payment:\x1b[0m ₹${amount} via ${selectedVpa}`);
    const confirm = await ask("Proceed? (Y/n): ");
    if (confirm.toLowerCase() === 'n') { console.log("Aborted."); return; }

    // Get Gateway ID
    const options = paymentOpts.success?.data?.data?.paymentOptions || [];
    const upiOption = options.find((o: any) => o.paymentMethodType === "UPI_COLLECT");
    const gatewayId = upiOption?.gatewayId || 22; // Default fallback

    log("STEP 5", `Initiating Payment via Gateway ${gatewayId}...`);

    const pay = await ucPost("growth/customerJourney/initiateCheckoutOrder", {
        city_key: null,
        journeyDetails: { id: draftOrderId, type: "REGULAR" },
        initiatePaymentPayload: {
            isSystemInitiated: false,
            isPayLaterSelected: false,
            sourceBreakup: [{ mode: "ONLINE", amount }],
            onlinePaymentInfo: {
                gatewayId,
                paymentMethodType: "UPI_COLLECT",
                paymentMethod: selectedVpa,
                saveInstrument: true,
                isSavedInstrument: isSaved,
                additionalParams: { "display_name": "Urban Company", "remarks": "CLI Booking" }
            },
        },
    }) as any;

    if (pay.success?.data?.isJourneyError) {
        error(`Payment Journey Error: ${pay.success.data.journeyErrorType}`);
        return;
    }
    if (pay.isError) {
        error(`Payment API Error: ${pay.err_message}`);
        return;
    }

    const pd = pay.success?.data?.paymentDetails;
    console.log("\n✅ \x1b[32mPayment Initiated Successfully!\x1b[0m");
    console.log(`Status: ${pd?.status}`);
    console.log(`Txn ID: ${pd?.vendorTransactionInfo?.processPaymentViaSDKParams?.vendorTransactionId}`);
    console.log("\n📱 \x1b[1mACTION REQUIRED: Check your UPI App to approve the request.\x1b[0m");

    rl.close();
    process.exit(0);
}

main().catch(e => {
    console.error(e);
    rl.close();
});
