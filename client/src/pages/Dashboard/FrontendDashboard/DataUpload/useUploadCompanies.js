import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import useAxiosPrivate from "../../../../hooks/useAxiosPrivate";
import { NOMADS_API_BASE_URL } from "../../../../constants/api";

export const UPLOAD_COMPANIES_QUERY_KEY = ["upload-companies"];

// The full company list takes ~30s on the live site, so the dropdowns load the
// country/type options first and then only the chosen group's companies.
const useUploadCompanies = (country, companyType) => {
  const axios = useAxiosPrivate();

  const {
    data: options = [],
    isLoading,
    isLoadingError: isOptionsError,
  } = useQuery({
    queryKey: ["upload-company-options"],
    queryFn: async () => {
      const res = await axios.get(
        `${NOMADS_API_BASE_URL}/company/destination-listing-counts`,
      );
      return res.data.data;
    },
  });

  const {
    data: companies = [],
    isLoading: isCompaniesLoading,
    isLoadingError: isCompaniesError,
  } = useQuery({
    queryKey: [...UPLOAD_COMPANIES_QUERY_KEY, country, companyType],
    enabled: !!country && !!companyType,
    queryFn: async ({ signal }) => {
      const res = await axios.get(
        `${NOMADS_API_BASE_URL}/company/companiesma`,
        { params: { country, type: companyType }, signal },
      );
      // A Nomads server without these filters returns every company.
      return res.data.filter(
        (c) => c.country === country && c.companyType === companyType,
      );
    },
  });

  const countries = useMemo(
    () => [...new Set(options.map((o) => o.country))],
    [options],
  );
  const types = useMemo(
    () => [
      ...new Set(
        options.filter((o) => o.country === country).map((o) => o.companyType),
      ),
    ],
    [options, country],
  );

  return {
    options,
    countries,
    types,
    companies,
    isLoading,
    isCompaniesLoading,
    isOptionsError,
    isCompaniesError,
  };
};

export default useUploadCompanies;
