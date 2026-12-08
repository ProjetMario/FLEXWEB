import * as React from "react";
import {createQuoteCheck} from "./quote-check.mjs";
export default createQuoteCheck(React, import.meta.env.PUBLIC_TURNSTILE_SITE_KEY);
