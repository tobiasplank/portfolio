// src/middleware.ts
import { defineMiddleware } from "astro:middleware";
import { getRelativeLocaleUrl } from "astro:i18n";
import {
    defaultLocale,
    locales,
    type locale,
} from "@/lib/i18n/locales";

function isLocale(value: string | undefined): value is locale {
    return locales.some(({ code }) => code === value);
}

function getLocaleFromPath(pathname: string): locale | undefined {
    const firstSegment = pathname.split("/")[1];
    return isLocale(firstSegment) ? firstSegment : undefined;
}

function isNonPageRequest(pathname: string): boolean {
    return (
        pathname.startsWith("/_astro/") ||
        pathname.startsWith("/api/") ||
        /\.[^/]+$/.test(pathname)
    );
}

export const onRequest = defineMiddleware(async (context, next) => {
    const { pathname, search } = context.url;

    // Assets und API-Routen nicht lokalisieren.
    if (isNonPageRequest(pathname)) {
        return next();
    }

    const pathLocale = getLocaleFromPath(pathname);

    // Bereits lokalisierte URL: normal ausführen und 404 abfangen.
    if (pathLocale) {
        const response = await next();

        const normalizedPath = pathname.replace(/\/+$/, "");
        const isLocale404Page = normalizedPath === `/${pathLocale}/404`;

        if (response.status === 404 && !isLocale404Page) {
            return context.redirect(getRelativeLocaleUrl(pathLocale, "404"), 302);
        }

        return response;
    }

    // Nicht lokalisierte URL: bevorzugte Browsersprache verwenden.
    const preferredLocale = isLocale(context.preferredLocale)
        ? context.preferredLocale
        : defaultLocale;

    const pathWithoutLeadingSlash = pathname.replace(/^\/+/, "");
    const localizedPath = pathWithoutLeadingSlash
        ? getRelativeLocaleUrl(preferredLocale, pathWithoutLeadingSlash)
        : getRelativeLocaleUrl(preferredLocale);

    const target = new URL(localizedPath, context.url);
    target.search = search;

    return context.redirect(target, 302);
});