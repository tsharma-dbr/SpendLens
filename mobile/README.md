# SpendLens mobile clients

Android and Apple clients open the same authenticated workspace in the device browser. Use the [workspace access guide](../docs/MEMBER_ACCESS.md) to enable the server and invite members. Android and iOS build instructions are in their respective folders.

The iPad package uses the SwiftUI application and assets from the iOS folder, placed under App alongside the Playground Package.swift manifest. The Scriptable client is in scriptable/SpendLens.js. All clients require internet access. The former offline HTML entry now links to the sign-in flow.
