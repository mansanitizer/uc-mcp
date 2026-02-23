
import { ucPost } from "./src/api.js";

async function debugPayment() {
    const draftOrderId = "699441f086d485002628aad6"; // Order ID from previous successful run
    const amount = 111;
    const cityKey = "city_bangalore_v2";
    const categoryKey = "insta_maids";

    console.log(`Debugging payment options for Order: ${draftOrderId}`);

    const response = await ucPost("monet/customers/getPaymentOptionsScreen", {
        city_key: null,
        customer: { id: "", eligibilityDetails: {} },
        location: { city: cityKey },
        payment: {
            flow: "CUSTOMER_SELLING_JOURNEY",
            flowId: draftOrderId,
            amount,
        },
        emiDetails: { isApplicable: false },
        areUCCreditsApplied: false,
        categoryKey,
        categoryKeys: [categoryKey],
        thirdPartyDetails: {},
        journeyDetails: { id: draftOrderId, type: "REGULAR" },
        couponDetails: { appliedCouponDetails: {} },
        payLaterDetails: {
            isDisabled: false,
            isHidden: true,
            disableReasons: [],
            allowedPaymentMediumsForPayLater: [],
        },
        amountToRedeemUcCreditsOn: amount,
        skipCache: false,
        sourceFlow: "preRequest",
        ucCreditsToBeApplied: 0,
    }) as any;

    if (response.isError) {
        console.error("Error fetching payment options:", response.err_message);
        return;
    }

    const data = response.success?.data?.data;
    console.log("PAYMENT OPTIONS DEBUG:");

    if (data?.savedPaymentInstruments) {
        console.log("Saved Instruments:", JSON.stringify(data.savedPaymentInstruments, null, 2));
    } else {
        console.log("No saved instruments found.");
    }

    if (data?.paymentOptions) {
        console.log("Available Payment Methods:", JSON.stringify(data.paymentOptions.map((p: any) => p.paymentMethodType), null, 2));
    }
}

debugPayment().catch(console.error);
