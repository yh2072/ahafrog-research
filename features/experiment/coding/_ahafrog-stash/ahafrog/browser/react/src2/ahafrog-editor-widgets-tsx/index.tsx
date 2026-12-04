/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { mountFnGenerator } from '../util/mountFnGenerator.js';
import { AhafrogCommandBarMain } from './AhafrogCommandBar.js';
import { AhafrogSelectionHelperMain } from './AhafrogSelectionHelper.js';

export const mountAhafrogCommandBar = mountFnGenerator(AhafrogCommandBarMain);

export const mountAhafrogSelectionHelper = mountFnGenerator(AhafrogSelectionHelperMain);