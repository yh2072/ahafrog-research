/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

export type AhafrogProjectItem = {
	key: string
	title: string
	creators: string
	year: string
}

export type AhafrogProjectJson = {
	version: 1
	collectionKey: string
	title: string
	workspacePath: string
	items: AhafrogProjectItem[]
}
