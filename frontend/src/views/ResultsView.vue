<template>
  <div
    class="min-h-screen"
  >
  <div class="fixed inset-0 bg-cover bg-center" style="background-image: url('/avtobuskaskopje.gif')"></div>
    <div class="fixed inset-0 bg-blue-900/50 pointer-events-none z-0"></div>

    <!-- Header -->
    <div class="px-2 sm:px-4 gap-2 sticky top-0 z-50 bg-blue-700 text-white px-4 py-3 flex items-center">
      <RouterLink to="/" class="text-blue-200 hover:text-white"> ← Назад </RouterLink>
      <div class="flex items-center mx-auto">
        <div class="hidden sm:block px-4 py-1.5 rounded-l-full bg-white/10 text-blue-100 text-md font-bold backdrop-blur-md shadow-sm"><i class="fa-solid fa-bus-simple"></i> Busly</div>
        <div class="rounded-l-full sm:rounded-l-none text-sm px-4 py-1.5 rounded-r-full bg-white/20 text-white text-md font-semibold backdrop-blur-md shadow-sm border-l border-white/10">СКОПЈЕ → {{ route.query.to }}</div>
      </div>
      <div class="text-blue-200 text-sm font-medium">
        {{ route.query.date }}
      </div>
    </div>

    <div class="relative z-10 max-w-7xl mx-auto md:ml-11 mt-4 p-2 sm:p-4">
      <!-- Search bar -->
      <div class="bg-white rounded-t-xl border-b shadow-sm p-4">
        <SearchForm :compact="true" />
        <DateSlider />
      </div>
      <p class="bg-blue-200 text-blue-800 font-bold mb-4 mt-0 text-center py-2 px-4 rounded-b-xl">
        {{ routesFoundText }}
      </p>

      <div v-if="store.loading" class="text-center py-12 text-white">Се вчитуваат автобуските линии...</div>
      <div v-else-if="store.error" class="text-red-600 text-center py-12">{{ store.error }}</div>

      <!-- Split layout -->
      <div v-else class="flex flex-col lg:flex-row gap-4 items-start">
        <div class="w-full lg:flex-1 min-w-0 lg:overflow-y-auto lg:max-h-[calc(100vh-323px)]">
          <RouteCard
            v-for="(r, i) in store.routes"
            :key="i"
            :r="r"
            :passengers="passengers"
            :badge="getBadge(r)"
            :selected="selectedRoute?.destination === r.destination && selectedRoute?.time === r.time"
            @select="
              selectedRoute = r;
              selectedDestination = r.destination;
            "
          />
        </div>

        <div class="w-full h-72 lg:h-auto lg:w-[440px] lg:flex-shrink-0 lg:sticky lg:top-[88px] lg:self-stretch">
          <RouteMap v-if="selectedDestination" :destination="selectedDestination" class="h-full" />
        </div>
      </div>
    </div>
  </div>
  <ChatWidget :defaultOpen="isDesktop" />
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useBusRouteStore } from "../stores/bus_routes";
import { useRouteBadges } from "../composables/useRouteBadges";
import type { BusRoute } from "../types/bus_route";
import RouteCard from "../components/RouteCard.vue";
import RouteMap from "../components/RouteMap.vue";
import SearchForm from "../components/SearchForm.vue";
import DateSlider from "../components/DateSlider.vue";
import ChatWidget from "../components/ChatWidget.vue";

const route = useRoute();
const store = useBusRouteStore();

const isDesktop = window.matchMedia("(min-width: 768px)").matches;

const passengers = computed(() => Number(route.query.p) || 1);

const selectedRoute = ref<BusRoute | null>(null);
const selectedDestination = ref<string>("");

const { getBadge } = useRouteBadges(computed(() => store.routes));

const routesFoundText = computed(() => {
  const count = store.routes.length;
  if (count === 0) return "Нема автобуски линии";
  if (count === 1) return "1 автобуска линија пронајдена";
  return `${count} автобуски линии пронајдени`;
});

onMounted(() => {
  store.search(String(route.query.to || ""), String(route.query.carrier || ""));
});

watch(
  () => store.routes,
  (newRoutes) => {
    if (newRoutes.length > 0) {
      selectedRoute.value = newRoutes[0];
      selectedDestination.value = newRoutes[0].destination;
    }
  },
);

watch(
  () => [route.query.to, route.query.carrier],
  ([newTo, newCarrier]) => {
    store.search(String(newTo || ""), String(newCarrier || ""));
  },
);
</script>
