import { AppSetting, AppSettings } from "./appSettings.js";

test("Settings interface matches enum", () => {
    const enumValues = Object.values(AppSetting) as string[];

    const object: AppSettings = {
        rules: "",
        globalUserIgnoreList: "",
        backupToWikiPage: false,
        commentString: "",
        includeSignoffForMods: false,
        locale: [""],
        secondsDelayBeforeSend: 0,
        postString: "",
        signoff: "",
        upgradeNotifierEnabled: false,
    };

    const interfaceKeys = Object.keys(object);

    const mappings = interfaceKeys.map(key => ({ key, isMapped: enumValues.includes(key) }));
    const expected = interfaceKeys.map(key => ({ key, isMapped: true }));

    expect(enumValues.length).toEqual(interfaceKeys.length);
    expect(mappings).toEqual(expected);
});
