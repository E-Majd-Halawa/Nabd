import { memo } from 'react';
import SecHome from './SecHome';
import SecServices from './SecServices';
import SecSymptoms from './SecSymptoms';
import SecGallery from './SecGallery';
import SecCertifications from './SecCertifications';
import SecJourney from './SecJourney';
import SecAbout from './SecAbout';
import SecWhy from './SecWhy';
import SecDoctors from './SecDoctors';
import SecTestimonials from './SecTestimonials';
import SecBeforeafter from './SecBeforeafter';
import SecPricing from './SecPricing';
import SecFaq from './SecFaq';
import SecBlock13 from './SecBlock13';
import SecLocation from './SecLocation';
import SecAppointment from './SecAppointment';
import SecResources from './SecResources';
import SecCalc from './SecCalc';
import SecBlog from './SecBlog';

function S04Main() {
  return (
    <main>
      <SecHome />


      
      <div className="trust wrap">
        <div style={{overflow: 'hidden'}}>
          <div className="trust-track" id="trustTrack"></div>
        </div>
      </div>

      
      
      <SecServices />
      <SecSymptoms />

      
      <div className="modal-overlay" id="serviceModal">
        <div className="modal-box" id="modalContent"></div>
      </div>

      
      
      <SecGallery />
      <SecCertifications />
      <SecJourney />
      <SecAbout />
      <SecWhy />
      <SecDoctors />
      <SecTestimonials />
      <SecBeforeafter />
      <SecPricing />
      <SecFaq />
      <SecBlock13 />
      <SecLocation />
      <SecAppointment />
      <SecResources />
      <SecCalc />
      <SecBlog />
    </main>
  );
}
export default memo(S04Main);
